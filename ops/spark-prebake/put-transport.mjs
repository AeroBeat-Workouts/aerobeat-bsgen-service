import {Agent as HttpAgent} from 'node:http';
import {Agent as HttpsAgent} from 'node:https';
import {createRequire} from 'node:module';

// Resolve the same handler version as the isolated vendor's S3 client.
const vendor = createRequire(new URL('../vendor/src/index.js', import.meta.url));
const {NodeHttpHandler} = createRequire(vendor.resolve('@aws-sdk/client-s3'))('@smithy/node-http-handler');

// Do not reuse an idle socket for a write. GET/HEAD retain the SDK pool.
// A reset on a fresh connection is still ambiguous; never retry it here.
class SparkS3Handler extends NodeHttpHandler {
  #writes = new NodeHttpHandler({
    httpAgent: new HttpAgent({keepAlive:false}),
    httpsAgent: new HttpsAgent({keepAlive:false}),
  });

  handle(request, options) {
    return request.method === 'PUT' ? this.#writes.handle(request, options) : super.handle(request, options);
  }

  destroy() {
    this.#writes.destroy();
    super.destroy();
  }
}

export function sparkS3Config() {
  return {maxAttempts:1, requestHandler:new SparkS3Handler()};
}
