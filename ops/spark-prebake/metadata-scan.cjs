'use strict';
// One approved foreground run under both operator-held writer locks. Never resume
// or replay a partial: its final request may have incurred an unknown charge.
const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const { setTimeout: delay } = require('node:timers/promises');
const sdk = require('node:module').createRequire(path.resolve(__dirname, '../../../aerobeat-vendor-aws/package.json'));
const { DynamoDBClient, DescribeTableCommand, ScanCommand } = sdk('@aws-sdk/client-dynamodb');
const { unmarshall } = sdk('@aws-sdk/util-dynamodb');
const region = 'us-east-1';
const TableName = 'aerobeat-catalog';
const output = path.resolve(__dirname, '../../.work/spark-prebake/charts.jsonl');
const cap = 250000;
// A 1 MiB eventual page costs ~128 RRUs before rounding. Allow another
// half unit per evaluated item (Limit 256) plus ample partition overhead.
const reserve = 512;
const fields = `provider mapId chartKey packageSha256 sourceVersionHash basePackageSha256 createdAt
  selectedMusicalProfile recipe.musicalVariants recipe.bsgenVersion recipe.musicalAnalysisVersion
  generatorFingerprint converterFingerprint bsgenVersion converterVersion
  variantHeuristicVersion modeVersion laneVersion kneesVersion musicalAnalysisVersion
  musicalVariantsSchemaVersion plannerVersion selectedMusicalProfilePresetVersion`.split(/\s+/);
const names = {};
const projection = fields.map(field => field.split('.').map(name => {
  names['#' + name] = name;
  return '#' + name;
}).join('.')).join(', ');

function guard(start = false) {
  const info = execFileSync('systemctl', ['--user', 'show', 'dsh-pico.service', '-p', 'MainPID', '-p', 'NRestarts', '-p', 'ControlGroup'], { encoding: 'utf8', timeout: 3000 });
  const group = info.match(/^ControlGroup=(\/[^\n]+\/dsh-pico\.service)$/m)?.[1];
  if (!group || !/^MainPID=645559$/m.test(info) || !/^NRestarts=0$/m.test(info)) throw Error('Pico service changed');
  const rss = Number(fs.readFileSync('/proc/645559/status', 'utf8').match(/^VmRSS:\s+(\d+) kB$/m)?.[1]) * 1024;
  const anon = Number(fs.readFileSync(`/sys/fs/cgroup${group}/memory.stat`, 'utf8').match(/^anon (\d+)$/m)?.[1]);
  if (!(rss > 0 && rss < (start ? 3.5e9 : 4e9) && anon > 0 && anon < (start ? 4.5e9 : 5e9))) {
    throw Error(`Pico memory stop: rss=${rss} anon=${anon}`);
  }
}

function chart(item) {
  const row = unmarshall(item);
  if (row.provider !== 'beatsaver' || !['mapId', 'chartKey', 'packageSha256'].every(k => typeof row[k] === 'string' && row[k])) {
    throw Error('unexpected chart identity');
  }
  if (row.bsgenVersion == null && row.recipe?.bsgenVersion != null) row.bsgenVersion = row.recipe.bsgenVersion;
  return JSON.stringify(row) + '\n';
}

async function run() {
  if (process.argv.length !== 3 || process.argv[2] !== '--scan-once' || process.env.AWS_PROFILE !== 'aerobeat' || process.env.AWS_REGION !== region) {
    throw Error('requires AWS_PROFILE=aerobeat AWS_REGION=us-east-1 and --scan-once');
  }
  guard(true);
  if (fs.existsSync(output) || fs.existsSync(output + '.partial')) throw Error('prior output exists; no replay');
  const config = { region, maxAttempts: 1, ignoreConfiguredEndpointUrls: true };
  const credentials = await new DynamoDBClient(config).config.credentials();
  // Verify the very same frozen credentials used for the table reads.
  const arn = execFileSync('aws', ['sts', 'get-caller-identity', '--query', 'Arn', '--output', 'text'], {
    encoding: 'utf8', timeout: 15000, stdio: ['ignore', 'pipe', 'ignore'],
    env: { PATH: process.env.PATH, HOME: process.env.HOME, AWS_REGION: region, AWS_DEFAULT_REGION: region,
      AWS_MAX_ATTEMPTS: '1', AWS_IGNORE_CONFIGURED_ENDPOINT_URLS: 'true', AWS_PAGER: '',
      AWS_ACCESS_KEY_ID: credentials.accessKeyId, AWS_SECRET_ACCESS_KEY: credentials.secretAccessKey,
      AWS_SESSION_TOKEN: credentials.sessionToken },
  }).trim();
  if (arn !== 'arn:aws:iam::843645575621:user/aerobeat-agent') throw Error('unexpected AWS identity');
  const db = new DynamoDBClient({ ...config, credentials });
  const stats = { pages: 0, evaluated: 0, charts: 0, confirmedRRUs: 0, pendingPage: false };
  try {
    guard(true);
    const { Table: table } = await db.send(new DescribeTableCommand({ TableName }));
    const bytes = table?.TableSizeBytes;
    console.log({ bytes, items: table?.ItemCount, estimatedRRUs: Math.ceil(bytes / 8192) });
    if (!Number.isSafeInteger(bytes) || bytes <= 0 || Math.ceil(bytes / 8192) + reserve >= cap) throw Error('table size unavailable or over budget');
    guard(true);
    const fd = fs.openSync(output + '.partial', 'wx', 0o600);
    let ExclusiveStartKey;
    try {
      do {
        if (stats.confirmedRRUs + reserve >= cap) throw Error('insufficient remaining page budget');
        guard(stats.pages === 0);
        stats.pendingPage = true;
        const page = await db.send(new ScanCommand({ TableName, ExclusiveStartKey, Limit: 256,
          ConsistentRead: false, ReturnConsumedCapacity: 'TOTAL', ProjectionExpression: projection,
          ExpressionAttributeNames: names, ExpressionAttributeValues: { ':provider': { S: 'beatsaver' } },
          FilterExpression: '#provider = :provider AND attribute_exists(#chartKey) AND attribute_exists(#packageSha256)',
        }), { abortSignal: AbortSignal.timeout(15000) });
        const units = page.ConsumedCapacity?.CapacityUnits;
        if (!(Number.isFinite(units) && units > 0)) throw Error('missing capacity');
        stats.confirmedRRUs += units;
        stats.pendingPage = false;
        stats.pages++;
        stats.evaluated += page.ScannedCount;
        if (units > reserve || page.Items?.length !== page.Count) throw Error('unexpected page');
        guard();
        fs.writeFileSync(fd, page.Items.map(chart).join(''));
        stats.charts += page.Count;
        if (stats.pages % 100 === 0) console.log(stats);
        ExclusiveStartKey = page.LastEvaluatedKey;
        if (!ExclusiveStartKey || !Object.keys(ExclusiveStartKey).length) break;
        await delay(Math.max(250, units * 4)); // serial, at most 250 RRUs/s averaged across pages
      } while (true);
      if (!stats.charts) throw Error('empty export');
      fs.fsyncSync(fd);
    } finally { fs.closeSync(fd); }
    guard();
    fs.linkSync(output + '.partial', output); // publish exclusively; never replace a snapshot
    fs.unlinkSync(output + '.partial');
  } finally {
    db.destroy();
    console.log(stats);
  }
}

if (require.main === module) run().catch(error => {
  console.error('Stopped; do not replay:', error.name === 'Error' && !error.code ? error.message : error.code || error.name);
  process.exitCode = 1;
});
module.exports = { guard, chart };
