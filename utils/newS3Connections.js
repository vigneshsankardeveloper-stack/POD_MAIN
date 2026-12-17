const { S3Client } = require("@aws-sdk/client-s3");

let client;

const getS3Client = () => {
  if (!client) {
    client = new S3Client({
      region: process.env.S3_REGION,
      credentials: {
        accessKeyId: process.env.S3_ACCESS_KEY_ID,
        secretAccessKey: process.env.S3_SECRET_ACCESS_KEY,
      },
    });
  }
  return client;
};

module.exports = { getS3Client };
