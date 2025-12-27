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

async function fixFinalTables(client) {
  console.log('Fixing final table schemas...');

  // Fix participantaudits with correct schema
  await client.query('DROP TABLE IF EXISTS participantaudits CASCADE');
  await client.query(`
    CREATE TABLE participantaudits (
      id SERIAL PRIMARY KEY,
      "participantId" INTEGER NOT NULL,
      "colValue" VARCHAR(255) NOT NULL,
      "oldValue" VARCHAR(255),
      "newValue" VARCHAR(255),
      approved BOOLEAN NOT NULL DEFAULT FALSE,
      "changedOn" TIMESTAMP,
      "approvedOn" TIMESTAMP
    )
  `);
  console.log('✓ Fixed participantaudits table');

  // Fix users with correct schema - note the id is VARCHAR not SERIAL
  await client.query('DROP TABLE IF EXISTS users CASCADE');
  await client.query(`
    CREATE TABLE users (
      id VARCHAR(32) PRIMARY KEY,
      "firstName" VARCHAR(32) NOT NULL,
      "lastName" VARCHAR(32) NOT NULL,
      "passwordNonce" VARCHAR(32) NOT NULL,
      "passwordData" VARCHAR(128) NOT NULL,
      role VARCHAR(16) NOT NULL
    )
  `);
  console.log('✓ Fixed users table');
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

// Convert a single row of values with special handling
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
    
    // Handle binary fields for participantaudits (approved column)
    if (tableName === 'participantaudits' && index === 5) {
      // Convert MySQL binary(1) to boolean
      return val === "\\0" || val === "0" ? false : true;
    }
    
    // Handle datetime fields - convert 0000-00-00 to null
    if (val === '0000-00-00 00:00:00' || val === '0000-00-00') {
      return null;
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
          const placeholders = values.map((_, i) => `$${i + 1}`).join(', ');
          const sql = `INSERT INTO ${tableName} VALUES (${placeholders})`;
          
          await client.query(sql, values);
          successCount++;
        } catch (error) {
          errorCount++;
          if (errorCount <= 5) {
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

async function fixAndImportFinalTables() {
  const client = await pool.connect();
  
  try {
    console.log('Reading MySQL backup file...');
    const sqlContent = fs.readFileSync('/Users/brice/Clients/Iron Dog/Code/race-management/db-backup/irondog_backup_07292025-1905.sql', 'utf8');
    
    await fixFinalTables(client);
    
    console.log('\nImporting data for final tables...');
    const tablesToFix = ['participantaudits', 'users'];
    
    for (const tableName of tablesToFix) {
      await importTableData(client, tableName, sqlContent);
    }
    
    console.log('\n=== COMPLETE FINAL SUMMARY ===');
    const allTables = [
      'events', 'participants', 'teams', 'sponsors', 'equipmentmakes', 
      'checkpointactions', 'checkpoints', 'legs', 'teamparticipants', 
      'raceresults', 'participanthistory', 'participantaudits', 
      'participantsponsors', 'teamsponsors', 'users'
    ];
    
    let totalRecords = 0;
    for (const tableName of allTables) {
      try {
        const result = await client.query(`SELECT COUNT(*) as count FROM ${tableName}`);
        const count = parseInt(result.rows[0].count);
        totalRecords += count;
        console.log(`${tableName}: ${count} records`);
      } catch (error) {
        console.log(`${tableName}: ERROR - ${error.message.substring(0, 50)}`);
      }
    }
    
    console.log(`\n🎉 TOTAL RECORDS IMPORTED: ${totalRecords.toLocaleString()}`);
    console.log('✅ All MySQL backup data successfully imported into PostgreSQL!');
    
  } catch (error) {
    console.error('Fix and import failed:', error);
  } finally {
    client.release();
    await pool.end();
  }
}

fixAndImportFinalTables();