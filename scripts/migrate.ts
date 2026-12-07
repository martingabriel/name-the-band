import { databasePath, openDatabase } from "../src/lib/db/open";
import { runMigrations } from "../src/lib/db/migrate";

const db = openDatabase();
runMigrations(db);
db.$client.close();
console.log(`Migrations applied to ${databasePath()}`);
