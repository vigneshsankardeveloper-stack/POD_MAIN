import { GetObjectCommand, PutObjectCommand } from "@aws-sdk/client-s3";
import { getS3Client } from "./newS3Connections";
import { credential } from "../services/credentials";

// Appends log entries to logs/YYYY-MM-DD.json in the S3 bucket (Admin Config > API Keys, or S3_BUCKET).
const appendLogsToS3 = async (entries: unknown[]) => {
  if (!entries.length) return;
  const client = getS3Client();
  const key = `logs/${new Date().toISOString().slice(0, 10)}.json`;

  let existing: unknown[] = [];
  try {
    const result = await client.send(
      new GetObjectCommand({ Bucket: credential("S3_BUCKET"), Key: key })
    );
    existing = JSON.parse((await result.Body?.transformToString()) || "[]");
  } catch (error) {
    if (error.name !== "NoSuchKey") throw error;
  }

  await client.send(
    new PutObjectCommand({
      Bucket: credential("S3_BUCKET"),
      Key: key,
      Body: JSON.stringify(existing.concat(entries)),
      ContentType: "application/json",
    })
  );
};

export { appendLogsToS3 };
