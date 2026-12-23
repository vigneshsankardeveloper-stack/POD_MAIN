import { S3Client } from "@aws-sdk/client-s3";

import { credential, onCredentialsChange } from "../services/credentials";

// Keys come from Admin Config > API Keys, else .env. A change on that page makes the next call build a new client.
let client: S3Client | undefined;
onCredentialsChange(() => { client = undefined; });
const need = (key: string) => {
  const value = credential(key);
  if (!value) throw new Error(`${key} is not set (Admin Config > API Keys, or .env)`);
  return value;
};

const getS3Client = () => {
  if (!client) {
    client = new S3Client({
      region: credential("S3_REGION"),
      credentials: {
        accessKeyId: need("S3_ACCESS_KEY_ID"),
        secretAccessKey: need("S3_SECRET_ACCESS_KEY"),
      },
    });
  }
  return client;
};

export { getS3Client };
