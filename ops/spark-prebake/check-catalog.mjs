import {setTimeout as delay} from 'node:timers/promises';
import {createRequire} from 'node:module';
import {createDynamoCatalogStore} from '../vendor/src/index.js';
const vendor = createRequire(new URL('../vendor/src/index.js', import.meta.url));
const {DynamoDBClient} = vendor('@aws-sdk/client-dynamodb');
const {DynamoDBDocumentClient} = vendor('@aws-sdk/lib-dynamodb');

// Sequential, read-only post-upload verification. Never retry a transaction.
export function checkCatalog(config={},log=console.error) {
  let client, store;
  return {async getChart(key) {
    for (let attempt=1; ; attempt++) {
      if (!client) {
        client = new DynamoDBClient({...config,maxAttempts:1});
        const doc = DynamoDBDocumentClient.from(client);
        store = createDynamoCatalogStore({table:'aerobeat-catalog',doc});
      }
      try { return await store.getChart(key); }
      catch (error) {
        if (error.code !== 'ECONNRESET' || attempt >= 3) throw error;
        client.destroy();
        client = null;
        const backoffMs = 500 * 2 ** (attempt-1);
        log(JSON.stringify({event:'db-read-retry',key,attempt,backoffMs,reason:error.code}));
        await delay(backoffMs);
      }
    }
  }};
}
