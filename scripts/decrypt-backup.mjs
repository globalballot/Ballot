import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import readline from "node:readline/promises";
import { stdin as input, stdout as output } from "node:process";

function usage() {
  console.error(
    "Usage: node scripts/decrypt-backup.mjs <path-to-backup.tar.gz.enc> [output-dir]"
  );
  process.exit(1);
}

const encryptedArg = process.argv[2];
if (!encryptedArg) {
  usage();
}

const encryptedPath = path.resolve(encryptedArg);
if (!fs.existsSync(encryptedPath)) {
  console.error(`Encrypted archive not found: ${encryptedPath}`);
  process.exit(1);
}

const defaultOutDir = path.resolve(
  "backups",
  `restore-${new Date().toISOString().replaceAll(":", "-").slice(0, 19)}`
);
const outputDir = path.resolve(process.argv[3] ?? defaultOutDir);

let passphrase = process.env.BACKUP_ENCRYPTION_PASSPHRASE?.trim() ?? "";
if (!passphrase) {
  const rl = readline.createInterface({ input, output });
  try {
    passphrase = (
      await rl.question(
        "Enter BACKUP_ENCRYPTION_PASSPHRASE (tip: set via env var to avoid terminal echo): "
      )
    ).trim();
  } finally {
    rl.close();
  }
}

if (!passphrase) {
  console.error("Error: Backup encryption passphrase cannot be empty.");
  process.exit(1);
}

fs.mkdirSync(outputDir, { recursive: true });
const tempTarPath = path.join(outputDir, "decrypted-backup.tar.gz");

try {
  const decryptResult = spawnSync(
    "openssl",
    [
      "enc",
      "-d",
      "-aes-256-cbc",
      "-pbkdf2",
      "-iter",
      "600000",
      "-salt",
      "-in",
      encryptedPath,
      "-out",
      tempTarPath,
      "-pass",
      "env:BACKUP_ENCRYPTION_PASSPHRASE",
    ],
    {
      stdio: "inherit",
      env: {
        ...process.env,
        BACKUP_ENCRYPTION_PASSPHRASE: passphrase,
      },
    }
  );

  if (decryptResult.status !== 0) {
    console.error("OpenSSL decryption failed. Verify passphrase and file.");
    process.exit(decryptResult.status ?? 1);
  }

  const extractResult = spawnSync(
    "tar",
    ["-xzf", tempTarPath, "-C", outputDir],
    { stdio: "inherit" }
  );

  if (extractResult.status !== 0) {
    console.error("Archive extraction failed.");
    process.exit(extractResult.status ?? 1);
  }
} finally {
  if (fs.existsSync(tempTarPath)) {
    fs.unlinkSync(tempTarPath);
  }
}

const expectedFiles = ["roles.sql", "schema.sql", "data.sql"];
for (const filename of expectedFiles) {
  const fullPath = path.join(outputDir, filename);
  if (!fs.existsSync(fullPath)) {
    console.error(`Warning: Expected file missing from archive: ${fullPath}`);
  }
}

console.log(`\nDecrypted backup extracted to: ${outputDir}`);
console.log("\nTo run a restore drill against a FRESH staging PostgreSQL/Supabase DB:");
console.log(
  `  psql "$TARGET_DB_URL" --single-transaction --variable ON_ERROR_STOP=1 -f "${path.join(outputDir, "roles.sql")}"`
);
console.log(
  `  psql "$TARGET_DB_URL" --single-transaction --variable ON_ERROR_STOP=1 -f "${path.join(outputDir, "schema.sql")}"`
);
console.log(
  `  psql "$TARGET_DB_URL" --single-transaction --variable ON_ERROR_STOP=1 -f "${path.join(outputDir, "data.sql")}"`
);
console.log(
  "\nReminder: Never commit decrypted SQL files. Delete the folder after completing the restore drill."
);
