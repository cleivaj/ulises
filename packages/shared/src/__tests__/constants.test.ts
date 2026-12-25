import assert from "node:assert/strict";
import { test } from "node:test";
import {
  APP_NAME,
  DEFAULT_QUOTA_BYTES,
  DOWNLOAD_URL_TTL_SECONDS,
  MAX_FILE_SIZE_BYTES,
  UPLOAD_URL_TTL_SECONDS,
  WORKSPACE_ROLES,
  FILE_KINDS,
} from "../constants";

test("shared constants are coherent", () => {
  assert.equal(APP_NAME, "Ulises");
  assert.ok(DEFAULT_QUOTA_BYTES >= MAX_FILE_SIZE_BYTES);
  assert.ok(UPLOAD_URL_TTL_SECONDS > 0 && UPLOAD_URL_TTL_SECONDS <= 60 * 60);
  assert.ok(DOWNLOAD_URL_TTL_SECONDS > 0 && DOWNLOAD_URL_TTL_SECONDS <= 60 * 60);
  assert.deepEqual([...WORKSPACE_ROLES], ["OWNER", "ADMIN", "MEMBER"]);
  assert.deepEqual([...FILE_KINDS], ["FILE", "FOLDER"]);
});
