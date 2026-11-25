import { neon } from "@neondatabase/serverless";
const db = neon(process.env.DATABASE_URL!);
const sqlText = process.argv.slice(2).join(" ");
db.query(sqlText).then((r) => console.table(r)).catch((e) => console.error(e.message));
