#!/usr/bin/env bun
/**
 * VPS break-glass (login-simplification.md §8.2): mint a NEW one-time owner setup code.
 *
 *   DB_PATH=/home/workspace/Projects/kids-chore-chart/data/chores.db bun scripts/household-setup-code.ts
 *
 * The code is written ONLY to HOUSEHOLD-BOOTSTRAP.txt beside the DB (mode 0600); this
 * script prints the file path, never the code. Any older unused code stops working.
 * Using the code ("I'm the household owner" in the app) sets new owner credentials and
 * signs out every old owner session. Points, pets and other people are untouched.
 */
import { getDb, closeDb } from '../server/src/db'
import { bootstrapFilePath, getHousehold, issueBootstrap } from '../server/src/household'

const db = getDb()
if (!getHousehold(db)) {
  console.error('No household row; start the server once so the migration runs.')
  process.exit(1)
}
issueBootstrap(db)
console.log(`New owner setup code written to ${bootstrapFilePath()} (0600). Read it on the VPS; do not paste it into chat.`)
closeDb()
