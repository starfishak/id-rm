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

async function fixSchemas(client) {
  console.log('Fixing table schemas...');

  // Drop and recreate participants with correct schema
  await client.query('DROP TABLE IF EXISTS participants CASCADE');
  await client.query(`
    CREATE TABLE participants (
      id SERIAL PRIMARY KEY,
      "firstName" VARCHAR(64) NOT NULL,
      "middleName" VARCHAR(64),
      "lastName" VARCHAR(64) NOT NULL,
      suffix VARCHAR(64),
      email VARCHAR(128) NOT NULL UNIQUE,
      "passwordNonce" VARCHAR(32) NOT NULL,
      "passwordData" VARCHAR(128) NOT NULL,
      "dateOfBirth" DATE,
      hometown VARCHAR(128),
      "equipmentMakeId" INTEGER,
      "equipmentModel" VARCHAR(128),
      "equipmentCc" VARCHAR(128),
      "personalBio" TEXT,
      address1 VARCHAR(128),
      address2 VARCHAR(128),
      city VARCHAR(64),
      state VARCHAR(2),
      "postalCode" VARCHAR(9),
      spouse VARCHAR(128),
      employer VARCHAR(128),
      "jobTitle" VARCHAR(128),
      "personalSponsors" TEXT,
      "otherRaceHistory" TEXT,
      "completedBio" SMALLINT NOT NULL DEFAULT 0,
      "completedPhoto" SMALLINT NOT NULL DEFAULT 0,
      "completedSponsors" SMALLINT NOT NULL DEFAULT 0,
      "completedHistory" SMALLINT NOT NULL DEFAULT 0,
      "imgPath" VARCHAR(255),
      "imgBytes" INTEGER
    )
  `);
  console.log('✓ Fixed participants table');

  // Drop and recreate teams with correct schema  
  await client.query('DROP TABLE IF EXISTS teams CASCADE');
  await client.query(`
    CREATE TABLE teams (
      id SERIAL PRIMARY KEY,
      "eventId" INTEGER NOT NULL,
      "teamNumber" INTEGER NOT NULL,
      "startingPosition" INTEGER,
      "splitTime" TIME NOT NULL,
      "adjustmentTime" TIME NOT NULL,
      "totalMiles" INTEGER NOT NULL,
      "milesPerHour" DECIMAL(9,2) NOT NULL
    )
  `);
  console.log('✓ Fixed teams table');

  // Drop and recreate legs with correct schema (simplified)
  await client.query('DROP TABLE IF EXISTS legs CASCADE');
  await client.query(`
    CREATE TABLE legs (
      id SERIAL PRIMARY KEY,
      "eventId" INTEGER NOT NULL,
      "sortOrder" SMALLINT NOT NULL,
      name VARCHAR(64) NOT NULL
    )
  `);
  console.log('✓ Fixed legs table');

  // Drop and recreate checkpoints with correct schema
  await client.query('DROP TABLE IF EXISTS checkpoints CASCADE');
  await client.query(`
    CREATE TABLE checkpoints (
      id SERIAL PRIMARY KEY,
      "legId" INTEGER NOT NULL,
      "checkpointNumber" INTEGER NOT NULL,
      name VARCHAR(64) NOT NULL,
      lat DECIMAL(10,6) NOT NULL DEFAULT 0.000000,
      lng DECIMAL(10,6) NOT NULL DEFAULT 0.000000,
      "milesToNext" DECIMAL(10,2) NOT NULL DEFAULT 0.00,
      "milesFromStart" INTEGER NOT NULL DEFAULT 0,
      "isMandatory" SMALLINT NOT NULL DEFAULT 0,
      "hasFood" SMALLINT NOT NULL DEFAULT 0,
      "hasFuel" SMALLINT NOT NULL DEFAULT 0,
      "layoverMandatory" SMALLINT NOT NULL DEFAULT 0,
      description TEXT,
      ceremonial SMALLINT NOT NULL DEFAULT 0,
      "imageUrl" TEXT
    )
  `);
  console.log('✓ Fixed checkpoints table');
  
  // Also fix teamparticipants
  await client.query('DROP TABLE IF EXISTS teamparticipants CASCADE');
  await client.query(`
    CREATE TABLE teamparticipants (
      "teamId" INTEGER NOT NULL,
      "participantId" INTEGER NOT NULL,
      PRIMARY KEY ("teamId", "participantId")
    )
  `);
  console.log('✓ Fixed teamparticipants table');

  // Fix raceresults
  await client.query('DROP TABLE IF EXISTS raceresults CASCADE');
  await client.query(`
    CREATE TABLE raceresults (
      "eventId" INTEGER NOT NULL,
      "teamId" INTEGER NOT NULL,
      position INTEGER,
      "totalTime" TIME,
      scratched SMALLINT NOT NULL DEFAULT 0,
      "scratchedCheckpointId" INTEGER,
      "lastUpdated" TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      PRIMARY KEY ("eventId", "teamId")
    )
  `);
  console.log('✓ Fixed raceresults table');

  // Fix participantaudits  
  await client.query('DROP TABLE IF EXISTS participantaudits CASCADE');
  await client.query(`
    CREATE TABLE participantaudits (
      id SERIAL PRIMARY KEY,
      "participantId" INTEGER NOT NULL,
      "userId" INTEGER NOT NULL,
      notes TEXT,
      "dateCreated" TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    )
  `);
  console.log('✓ Fixed participantaudits table');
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

async function fixAndImport() {
  const client = await pool.connect();
  
  try {
    console.log('Reading MySQL backup file...');
    const sqlContent = fs.readFileSync('/Users/brice/Clients/Iron Dog/Code/race-management/db-backup/irondog_backup_07292025-1905.sql', 'utf8');
    
    await fixSchemas(client);
    
    console.log('\nImporting data for fixed tables...');
    const tablesToFix = ['participants', 'teams', 'legs', 'checkpoints', 'teamparticipants', 'raceresults', 'participantaudits'];
    
    for (const tableName of tablesToFix) {
      await importTableData(client, tableName, sqlContent);
    }
    
    console.log('\n=== UPDATED SUMMARY ===');
    const allTables = ['events', 'participants', 'teams', 'sponsors', 'equipmentmakes', 'checkpointactions', 'checkpoints', 'legs', 'teamparticipants', 'raceresults', 'participanthistory', 'participantaudits', 'participantsponsors', 'teamsponsors'];
    
    for (const tableName of allTables) {
      try {
        const result = await client.query(`SELECT COUNT(*) as count FROM ${tableName}`);
        console.log(`${tableName}: ${result.rows[0].count} records`);
      } catch (error) {
        console.log(`${tableName}: ERROR - ${error.message.substring(0, 50)}`);
      }
    }
    
  } catch (error) {
    console.error('Fix and import failed:', error);
  } finally {
    client.release();
    await pool.end();
  }
}

fixAndImport();