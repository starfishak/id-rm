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

async function fixRemainingSchemas(client) {
  console.log('Fixing remaining table schemas...');

  // Fix teams table to use INTERVAL instead of TIME for values over 24 hours
  await client.query('DROP TABLE IF EXISTS teams CASCADE');
  await client.query(`
    CREATE TABLE teams (
      id SERIAL PRIMARY KEY,
      "eventId" INTEGER NOT NULL,
      "teamNumber" INTEGER NOT NULL,
      "startingPosition" INTEGER,
      "splitTime" INTERVAL NOT NULL,
      "adjustmentTime" INTERVAL NOT NULL,
      "totalMiles" INTEGER NOT NULL,
      "milesPerHour" DECIMAL(9,2) NOT NULL
    )
  `);
  console.log('✓ Fixed teams table with INTERVAL types');

  // Fix teamparticipants with isCaptain field
  await client.query('DROP TABLE IF EXISTS teamparticipants CASCADE');
  await client.query(`
    CREATE TABLE teamparticipants (
      "teamId" INTEGER NOT NULL,
      "participantId" INTEGER NOT NULL,
      "isCaptain" BOOLEAN DEFAULT FALSE,
      PRIMARY KEY ("teamId", "participantId")
    )
  `);
  console.log('✓ Fixed teamparticipants table');

  // Fix raceresults with complete schema
  await client.query('DROP TABLE IF EXISTS raceresults CASCADE');
  await client.query(`
    CREATE TABLE raceresults (
      id SERIAL PRIMARY KEY,
      "eventId" INTEGER NOT NULL,
      position SMALLINT NOT NULL,
      "teamId" INTEGER NOT NULL DEFAULT 0,
      "teamScratched" SMALLINT NOT NULL DEFAULT 0,
      "teamStartingOrder" INTEGER NOT NULL DEFAULT 0,
      "teamNumber" INTEGER NOT NULL DEFAULT 0,
      "teamParticipants" VARCHAR(128) NOT NULL,
      "statusMessage" VARCHAR(128) NOT NULL,
      "layoverElapsed" SMALLINT NOT NULL DEFAULT 0,
      "layoverTotal" SMALLINT NOT NULL,
      "lastActionType" VARCHAR(16) NOT NULL,
      "lastActionTime" TIMESTAMP NOT NULL,
      "checkpointFrom" VARCHAR(64) NOT NULL,
      "checkpointTo" VARCHAR(64),
      "totalSplitTime" INTERVAL NOT NULL,
      "totalAdjustmentTime" INTERVAL NOT NULL,
      "totalTime" INTERVAL NOT NULL,
      "totalMiles" DECIMAL(9,2) NOT NULL,
      "milesPerHour" DECIMAL(9,2) NOT NULL,
      "lastNote" VARCHAR(128),
      "highestCheckpointNumber" INTEGER NOT NULL,
      "rowTimestamp" TIMESTAMP NOT NULL
    )
  `);
  console.log('✓ Fixed raceresults table');

  // Fix participantaudits with complete schema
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

// Convert TIME values to INTERVAL (handle values > 24 hours)
function convertTimeToInterval(timeStr) {
  if (!timeStr || timeStr === 'NULL') return null;
  
  // Remove quotes if present
  timeStr = timeStr.replace(/'/g, '');
  
  // Handle negative times (adjustments)
  const isNegative = timeStr.startsWith('-');
  if (isNegative) {
    timeStr = timeStr.substring(1);
  }
  
  // Parse HH:MM:SS format
  const parts = timeStr.split(':');
  if (parts.length === 3) {
    const hours = parseInt(parts[0]);
    const minutes = parseInt(parts[1]);
    const seconds = parseInt(parts[2]);
    
    // Convert to PostgreSQL interval format
    let interval = `${hours}:${minutes.toString().padStart(2, '0')}:${seconds.toString().padStart(2, '0')}`;
    
    if (isNegative) {
      interval = '-' + interval;
    }
    
    return `'${interval}'`;
  }
  
  return `'${timeStr}'`;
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

// Convert a single row of values with special handling for teams
function convertRowValues(valueString, tableName) {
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
  
  return values.map((val, index) => {
    val = val.trim();
    if (val === 'NULL') return null;
    if (val.startsWith("'") && val.endsWith("'")) {
      val = val.slice(1, -1).replace(/\\'/g, "'").replace(/\\"/g, '"');
    }
    if (val === '') return null;
    
    // Special handling for teams table TIME fields
    if (tableName === 'teams' && (index === 4 || index === 5)) { // splitTime and adjustmentTime columns
      return convertTimeToInterval(`'${val}'`);
    }
    
    // Special handling for raceresults INTERVAL fields
    if (tableName === 'raceresults' && (index === 15 || index === 16 || index === 17)) {
      return convertTimeToInterval(`'${val}'`);
    }
    
    // Handle bit fields for teamparticipants
    if (tableName === 'teamparticipants' && index === 2) {
      // Convert MySQL bit(1) to boolean
      return val === "b'1'" || val === '1' ? true : false;
    }
    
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
          const values = convertRowValues(rowStr, tableName);
          
          // Create placeholders, handling interval conversion
          const placeholders = values.map((val, i) => {
            if (tableName === 'teams' && (i === 4 || i === 5) && typeof val === 'string' && val.startsWith("'")) {
              return `${val}::interval`;
            }
            if (tableName === 'raceresults' && (i === 15 || i === 16 || i === 17) && typeof val === 'string' && val.startsWith("'")) {
              return `${val}::interval`;
            }
            return `$${i + 1}`;
          });
          
          // Filter out interval values from parameters since they're inline
          const params = values.filter((val, i) => {
            if (tableName === 'teams' && (i === 4 || i === 5) && typeof val === 'string' && val.startsWith("'")) {
              return false;
            }
            if (tableName === 'raceresults' && (i === 15 || i === 16 || i === 17) && typeof val === 'string' && val.startsWith("'")) {
              return false;
            }
            return true;
          });
          
          // Adjust placeholders for remaining parameters
          let paramIndex = 1;
          const adjustedPlaceholders = placeholders.map(ph => {
            if (ph.startsWith('$')) {
              return `$${paramIndex++}`;
            }
            return ph;
          });
          
          const sql = `INSERT INTO ${tableName} VALUES (${adjustedPlaceholders.join(', ')})`;
          
          await client.query(sql, params);
          successCount++;
        } catch (error) {
          errorCount++;
          if (errorCount <= 3) {
            console.error(`Row error in ${tableName}:`, error.message.substring(0, 150));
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

async function fixAndImportRemaining() {
  const client = await pool.connect();
  
  try {
    console.log('Reading MySQL backup file...');
    const sqlContent = fs.readFileSync('/Users/brice/Clients/Iron Dog/Code/race-management/db-backup/irondog_backup_07292025-1905.sql', 'utf8');
    
    await fixRemainingSchemas(client);
    
    console.log('\nImporting data for remaining tables...');
    const tablesToFix = ['teams', 'teamparticipants', 'raceresults', 'participantaudits'];
    
    for (const tableName of tablesToFix) {
      await importTableData(client, tableName, sqlContent);
    }
    
    console.log('\n=== FINAL COMPLETE SUMMARY ===');
    const allTables = ['events', 'participants', 'teams', 'sponsors', 'equipmentmakes', 'checkpointactions', 'checkpoints', 'legs', 'teamparticipants', 'raceresults', 'participanthistory', 'participantaudits', 'participantsponsors', 'teamsponsors', 'users'];
    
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

fixAndImportRemaining();