// QA helper: credit a THROWAWAY QA account in the DB named by DB_PATH. Refuses the live DB path.
import { getDb } from '../server/src/db'
import { postLedger } from '../server/src/economy'
if (!process.env.DB_PATH || /data\/chores\.db$/.test(process.env.DB_PATH)) throw new Error('qa-fund needs an isolated DB_PATH')
const [name, amount] = [process.argv[2], Number(process.argv[3])]
const db = getDb()
const u = db.query('SELECT id FROM users WHERE display_name = ?').get(name) as { id: string } | null
if (!u || !name.startsWith('QA-')) throw new Error('QA account not found')
postLedger(db, { userId: u.id, kind: 'admin_adjust', sc: amount, localDay: new Date().toISOString().slice(0, 10), note: 'QA funding', createdBy: u.id } as any)
console.log('funded', name, amount)
