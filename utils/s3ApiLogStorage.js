const { GetObjectCommand, PutObjectCommand } = require("@aws-sdk/client-s3");
const { getS3Client } = require("./newS3Connections");

// Appends log entries to logs/YYYY-MM-DD.json in S3_BUCKET.
const appendLogsToS3 = async (entries) => {
  if (!entries.length) return;
  const client = getS3Client();
  const key = `logs/${new Date().toISOString().slice(0, 10)}.json`;

  let existing = [];
  try {
    const result = await client.send(
      new GetObjectCommand({ Bucket: process.env.S3_BUCKET, Key: key })
    );
    existing = JSON.parse(await result.Body.transformToString());
  } catch (error) {
    if (error.name !== "NoSuchKey") throw error;
  }

  await client.send(
    new PutObjectCommand({
      Bucket: process.env.S3_BUCKET,
      Key: key,
      Body: JSON.stringify(existing.concat(entries)),
      ContentType: "application/json",
    })
  );
};

module.exports = { appendLogsToS3 };
