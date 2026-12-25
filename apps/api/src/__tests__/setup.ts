import "reflect-metadata";
import "dotenv/config";

// Dedupe/segurança dos testes unitários (não ligam à BD real).
process.env.NODE_ENV = "test";
process.env.JWT_SECRET ??= "test-jwt-secret-0123456789-0123456789";
process.env.STORAGE_BUCKET ??= "test-bucket";
process.env.STORAGE_ENDPOINT ??= "http://localhost:9000";
process.env.STORAGE_ACCESS_KEY_ID ??= "test";
process.env.STORAGE_SECRET_ACCESS_KEY ??= "test";
