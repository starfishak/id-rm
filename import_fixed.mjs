#!/usr/bin/env node

import fs from 'fs';
import pkg from 'pg';
const { Pool } = pkg;

// Database connection
const pool = new Pool({
  user: 'iron',
  host: 'localhost',
  database: 'irondog',
  password: 'dogpass',
  port: 5432,
});

async function createTablesManually(client) {
  const tableDefinitions = {
    users: `
      CREATE TABLE users (
        id SERIAL PRIMARY KEY,
        username VARCHAR(32) NOT NULL,
        password VARCHAR(255) NOT NULL,
        "firstName" VARCHAR(32) NOT NULL,
        "lastName" VARCHAR(32) NOT NULL
      )`,
    
    equipmentmakes: `
      CREATE TABLE equipmentmakes (
        id SERIAL PRIMARY KEY,
        name VARCHAR(64) NOT NULL
      )`,
    
    sponsors: `
      CREATE TABLE sponsors (
        id SERIAL PRIMARY KEY,
        "companyName" VARCHAR(128),
        "contactName" VARCHAR(64),
        address1 VARCHAR(64),
        address2 VARCHAR(64),
        city VARCHAR(32),
        state VARCHAR(2),
        "zipCode" VARCHAR(16),
        phone VARCHAR(16),
        email VARCHAR(64),
        website VARCHAR(128)
      )`,
    
    events: `
      CREATE TABLE events (
        id SERIAL PRIMARY KEY,
        name VARCHAR(64) NOT NULL,
        archived SMALLINT NOT NULL DEFAULT 0,
        "regClosed" TIMESTAMP,
        "totalLayoverHours" INTEGER NOT NULL DEFAULT 0
      )`,
    
    legs: `
      CREATE TABLE legs (
        id SERIAL PRIMARY KEY,
        "eventId" INTEGER NOT NULL,
        "sortOrder" SMALLINT NOT NULL,
        name VARCHAR(64) NOT NULL,
        "startCheckpointId" INTEGER NOT NULL,
        "endCheckpointId" INTEGER NOT NULL,
        miles DECIMAL(5,2)
      )`,
    
    checkpoints: `
      CREATE TABLE checkpoints (
        id SERIAL PRIMARY KEY,
        "legId" INTEGER NOT NULL,
        "checkpointNumber" SMALLINT NOT NULL,
        name VARCHAR(64) NOT NULL,
        latitude DECIMAL(8,6),
        longitude DECIMAL(9,6)
      )`,
    
    participants: `
      CREATE TABLE participants (
        id SERIAL PRIMARY KEY,
        "firstName" VARCHAR(32) NOT NULL,
        "lastName" VARCHAR(32) NOT NULL,
        "dateOfBirth" DATE,
        address1 VARCHAR(64),
        address2 VARCHAR(64),
        city VARCHAR(32),
        state VARCHAR(2),
        "zipCode" VARCHAR(16),
        "homePhone" VARCHAR(16),
        "workPhone" VARCHAR(16),
        "mobilePhone" VARCHAR(16),
        email VARCHAR(64),
        "emergencyContactName" VARCHAR(64),
        "emergencyContactPhone" VARCHAR(16),
        "emergencyContactRelationship" VARCHAR(32),
        spouse VARCHAR(32),
        employer VARCHAR(64),
        "jobTitle" VARCHAR(64),
        "equipmentMakeId" INTEGER,
        "equipmentModel" VARCHAR(32),
        "equipmentYear" INTEGER,
        "personalBio" TEXT,
        "personalSponsors" TEXT,
        "otherRaceHistory" TEXT,
        "lastUpdateUserId" VARCHAR(32) NOT NULL,
        "lastUpdateTimestamp" TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      )`,
    
    teams: `
      CREATE TABLE teams (
        id SERIAL PRIMARY KEY,
        "eventId" INTEGER NOT NULL,
        "teamNumber" INTEGER NOT NULL,
        name VARCHAR(64) NOT NULL,
        captain INTEGER,
        "timeIn" TIME,
        "timeOut" TIME,
        "totalTime" TIME,
        scratched SMALLINT NOT NULL DEFAULT 0,
        "scratchedCheckpointId" INTEGER,
        "lastUpdateUserId" VARCHAR(32) NOT NULL,
        "lastUpdateTimestamp" TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      )`,
    
    teamparticipants: `
      CREATE TABLE teamparticipants (
        "teamId" INTEGER NOT NULL,
        "participantId" INTEGER NOT NULL
      )`,
    
    checkpointactions: `
      CREATE TABLE checkpointactions (
        id SERIAL PRIMARY KEY,
        "eventId" INTEGER NOT NULL,
        "checkpointId" INTEGER NOT NULL,
        "teamId" INTEGER NOT NULL,
        "actionType" VARCHAR(16) NOT NULL,
        "actionTypeIndex" SMALLINT NOT NULL,
        "actionDateTime" TIMESTAMP,
        "actionTime" TIME,
        "onLayover" SMALLINT NOT NULL,
        "layoverHours" INTEGER NOT NULL,
        scratched SMALLINT NOT NULL,
        note TEXT,
        "lastUpdateUserId" VARCHAR(32) NOT NULL,
        "lastUpdateTimestamp" TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      )`,
    
    raceresults: `
      CREATE TABLE raceresults (
        "eventId" INTEGER NOT NULL,
        "teamId" INTEGER NOT NULL,
        position INTEGER,
        "totalTime" TIME,
        scratched SMALLINT NOT NULL DEFAULT 0,
        "scratchedCheckpointId" INTEGER,
        "lastUpdated" TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      )`,
    
    participanthistory: `
      CREATE TABLE participanthistory (
        id SERIAL PRIMARY KEY,
        "participantId" INTEGER NOT NULL,
        "fieldName" VARCHAR(32) NOT NULL,
        "oldValue" TEXT,
        "newValue" TEXT,
        active SMALLINT NOT NULL DEFAULT 1,
        "dateCreated" TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        "dateUpdated" TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      )`,
    
    participantaudits: `
      CREATE TABLE participantaudits (
        id SERIAL PRIMARY KEY,
        "participantId" INTEGER NOT NULL,
        "userId" INTEGER NOT NULL,
        notes TEXT,
        "dateCreated" TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      )`,
    
    participantsponsors: `
      CREATE TABLE participantsponsors (
        "participantId" INTEGER NOT NULL,
        "sponsorId" INTEGER NOT NULL,
        "sortOrder" INTEGER NOT NULL DEFAULT 0
      )`,
    
    teamsponsors: `
      CREATE TABLE teamsponsors (
        "sponsorId" INTEGER NOT NULL,
        "teamId" INTEGER NOT NULL,
        "sortOrder" INTEGER NOT NULL DEFAULT 0
      )`
  };

  // Drop all tables first
  const tableNames = Object.keys(tableDefinitions);
  for (const tableName of tableNames.reverse()) {
    try {
      await client.query(`DROP TABLE IF EXISTS ${tableName} CASCADE`);
    } catch (error) {
      // Ignore errors
    }
  }

  // Create tables
  for (const [tableName, sql] of Object.entries(tableDefinitions)) {
    try {
      await client.query(sql);
      console.log(`✓ Created table: ${tableName}`);
    } catch (error) {
      console.error(`Error creating ${tableName}:`, error.message);
    }
  }
}

// Parse VALUES clause more carefully
function parseValues(valuesString) {
  const rows = [];
  let current = '';
  let inString = false;
  let parenDepth = 0;
  let i = 0;
  
  // Skip "VALUES " prefix
  const start = valuesString.indexOf('VALUES ') + 7;
  
  for (i = start; i < valuesString.length; i++) {
    const char = valuesString[i];
    
    if (char === "'" && valuesString[i-1] !== '\\') {
      inString = !inString;
    }
    
    if (!inString) {
      if (char === '(') {
        parenDepth++;
        if (parenDepth === 1) {
          current = '';
          continue;
        }
      } else if (char === ')') {
        parenDepth--;
        if (parenDepth === 0) {
          rows.push(current);
          current = '';
          continue;
        }
      } else if (char === ',' && parenDepth === 0) {
        continue; // Skip commas between rows
      }
    }
    
    if (parenDepth > 0) {
      current += char;
    }
  }
  
  return rows;
}

// Convert a single row of values
function convertRowValues(valueString) {
  const values = [];
  let current = '';
  let inString = false;
  
  for (let i = 0; i < valueString.length; i++) {
    const char = valueString[i];
    
    if (char === "'" && valueString[i-1] !== '\\') {
      inString = !inString;
      current += char;
    } else if (char === ',' && !inString) {
      values.push(current.trim());
      current = '';
    } else {
      current += char;
    }
  }
  
  if (current.trim()) {
    values.push(current.trim());
  }
  
  return values.map(val => {
    val = val.trim();
    if (val === 'NULL') return null;
    if (val.startsWith("'") && val.endsWith("'")) {
      return val.slice(1, -1).replace(/\\'/g, "'").replace(/\\"/g, '"');
    }
    if (val === '') return null;
    return val;
  });
}

async function importTableData(client, tableName, sqlContent) {
  const insertRegex = new RegExp(`INSERT INTO \`${tableName}\` VALUES[^;]*;`, 'g');
  const matches = sqlContent.match(insertRegex);
  
  if (!matches) {
    console.log(`No data found for ${tableName}`);
    return;
  }
  
  console.log(`Importing ${tableName}...`);
  let successCount = 0;
  let errorCount = 0;
  
  for (const match of matches) {
    try {
      const rows = parseValues(match);
      
      for (const rowStr of rows) {
        try {
          const values = convertRowValues(rowStr);
          const placeholders = values.map((_, i) => `$${i + 1}`).join(', ');
          const sql = `INSERT INTO ${tableName} VALUES (${placeholders})`;
          
          await client.query(sql, values);
          successCount++;
        } catch (error) {
          errorCount++;
          if (errorCount <= 3) {
            console.error(`Row error in ${tableName}:`, error.message.substring(0, 100));
          }
        }
      }
    } catch (error) {
      errorCount++;
      if (errorCount <= 3) {
        console.error(`Parse error in ${tableName}:`, error.message.substring(0, 100));
      }
    }
  }
  
  const result = await client.query(`SELECT COUNT(*) as count FROM ${tableName}`);
  console.log(`✓ ${tableName}: ${result.rows[0].count} records (${successCount} successful, ${errorCount} errors)`);
}

async function importAll() {
  const client = await pool.connect();
  
  try {
    console.log('Reading MySQL backup file...');
    const sqlContent = fs.readFileSync('/Users/brice/Clients/Iron Dog/Code/race-management/db-backup/irondog_backup_07292025-1905.sql', 'utf8');
    
    console.log('Creating tables...');
    await createTablesManually(client);
    
    console.log('\nImporting data...');
    const tableOrder = [
      'users', 'equipmentmakes', 'sponsors', 'events', 'participants', 
      'legs', 'checkpoints', 'teams', 'teamparticipants', 
      'checkpointactions', 'raceresults', 'participanthistory', 
      'participantaudits', 'participantsponsors', 'teamsponsors'
    ];
    
    for (const tableName of tableOrder) {
      await importTableData(client, tableName, sqlContent);
    }
    
    console.log('\n=== FINAL SUMMARY ===');
    const summary = await client.query(`
      SELECT 
        schemaname,
        tablename,
        n_tup_ins as inserted_rows
      FROM pg_stat_user_tables 
      WHERE schemaname = 'public'
      ORDER BY tablename
    `);
    
    for (const row of summary.rows) {
      const count = await client.query(`SELECT COUNT(*) as count FROM ${row.tablename}`);
      console.log(`${row.tablename}: ${count.rows[0].count} records`);
    }
    
  } catch (error) {
    console.error('Import failed:', error);
  } finally {
    client.release();
    await pool.end();
  }
}

importAll();