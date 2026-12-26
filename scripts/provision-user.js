import { openStore } from "../src/store.js";
import { resolve } from "node:path";

const id = process.argv[2];
const password = process.env.CAREPLANK_ACCOUNT_PASSWORD;
if (!id || !password) {
  console.error(
    "Provide a synthetic account ID and CAREPLANK_ACCOUNT_PASSWORD through the environment.",
  );
  process.exit(1);
}
const store = openStore(
  process.env.DATABASE_PATH ?? resolve("runtime", "careplank.sqlite"),
);
try {
  store.seed();
  await store.provision(id, password, process.env.CAREPLANK_ACCOUNT_EMAIL);
  console.log(`Credentials updated for ${id}; existing sessions revoked.`);
} finally {
  store.db.close();
}
