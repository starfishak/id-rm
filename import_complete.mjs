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

// Extract CREATE TABLE statements and convert MySQL to PostgreSQL
function convertMySQLToPostgreSQL(mysqlCreateTable) {
  let pgSQL = mysqlCreateTable
    // Replace backticks with double quotes
    .replace(/`([^`]+)`/g, '"$1"')
    
    // Convert data types
    .replace(/int\s+unsigned\s+NOT\s+NULL\s+AUTO_INCREMENT/g, 'SERIAL')
    .replace(/int\s+unsigned/g, 'INTEGER')
    .replace(/tinyint\s+unsigned/g, 'SMALLINT')
    .replace(/tinyint/g, 'SMALLINT')
    .replace(/datetime/g, 'TIMESTAMP')
    .replace(/varchar\((\d+)\)/g, 'VARCHAR($1)')
    .replace(/decimal\((\d+),(\d+)\)/g, 'DECIMAL($1,$2)')
    .replace(/text/g, 'TEXT')
    .replace(/time/g, 'TIME')
    
    // Remove MySQL-specific clauses
    .replace(/ENGINE=InnoDB/g, '')
    .replace(/AUTO_INCREMENT=\d+/g, '')
    .replace(/DEFAULT CHARSET=\w+/g, '')
    .replace(/COLLATE=\w+/g, '')
    
    // Fix timestamp defaults
    .replace(/timestamp\s+NOT\s+NULL\s+DEFAULT\s+CURRENT_TIMESTAMP\s+ON\s+UPDATE\s+CURRENT_TIMESTAMP/g, 'TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP')
    
    // Clean up extra whitespace and commas
    .replace(/,\s*\)/g, ')')
    .replace(/\s+/g, ' ')
    .trim();
    
  return pgSQL;
}

// Extract all CREATE TABLE statements
function extractCreateTables(sqlContent) {
  const createTableRegex = /CREATE TABLE `([^`]+)` \(([\s\S]*?)\);/g;
  const tables = {};
  let match;
  
  while ((match = createTableRegex.exec(sqlContent)) !== null) {
    const tableName = match[1];
    const createStatement = match[0];
    tables[tableName] = convertMySQLToPostgreSQL(createStatement);
  }
  
  return tables;
}

// Extract INSERT statements for a table
function extractInserts(sqlContent, tableName) {
  // Look for INSERT INTO `tablename` VALUES ... patterns
  const insertRegex = new RegExp(`INSERT INTO \`${tableName}\` VALUES[^;]*;`, 'g');
  const inserts = [];
  let match;
  
  while ((match = insertRegex.exec(sqlContent)) !== null) {
    let insertSQL = match[0]
      // Replace table name
      .replace(`\`${tableName}\``, `"${tableName}"`)
      // Handle MySQL-specific syntax
      .replace(/_binary\s+'([^']*)'/g, "'$1'")
      .replace(/'0000-00-00'/g, 'NULL')
      .replace(/'0000-00-00 00:00:00'/g, 'NULL');
    
    inserts.push(insertSQL);
  }
  
  return inserts;
}

async function importComplete() {
  const client = await pool.connect();
  
  try {
    console.log('Reading MySQL backup file...');
    const sqlContent = fs.readFileSync('/Users/brice/Clients/Iron Dog/Code/race-management/db-backup/irondog_backup_07292025-1905.sql', 'utf8');
    
    console.log('Extracting table definitions...');
    const tables = extractCreateTables(sqlContent);
    
    const tableNames = Object.keys(tables);
    console.log(`Found ${tableNames.length} tables:`, tableNames.join(', '));
    
    // Drop existing tables in dependency order
    const dropOrder = ['teamsponsors', 'teamparticipants', 'teams', 'participantsponsors', 'participanthistory', 'participantaudits', 'participants', 'checkpointactions', 'raceresults', 'checkpoints', 'legs', 'events', 'sponsors', 'equipmentmakes', 'users'];
    
    for (const tableName of dropOrder) {
      if (tables[tableName]) {
        try {
          await client.query(`DROP TABLE IF EXISTS "${tableName}" CASCADE`);
          console.log(`Dropped table: ${tableName}`);
        } catch (error) {
          console.log(`Note: Could not drop ${tableName} (may not exist)`);
        }
      }
    }
    
    // Create tables in reverse dependency order
    const createOrder = [...dropOrder].reverse();
    
    for (const tableName of createOrder) {
      if (tables[tableName]) {
        try {
          console.log(`Creating table: ${tableName}`);
          await client.query(tables[tableName]);
          console.log(`✓ Created: ${tableName}`);
        } catch (error) {
          console.error(`Error creating ${tableName}:`, error.message);
        }
      }
    }
    
    // Import data for each table
    for (const tableName of createOrder) {
      if (tables[tableName]) {
        console.log(`\nImporting data for: ${tableName}`);
        const inserts = extractInserts(sqlContent, tableName);
        console.log(`Found ${inserts.length} INSERT statements`);
        
        let successCount = 0;
        let errorCount = 0;
        
        for (const insertSQL of inserts) {
          try {
            await client.query(insertSQL);
            successCount++;
          } catch (error) {
            errorCount++;
            if (errorCount <= 3) { // Only show first few errors
              console.error(`Error in ${tableName}:`, error.message.substring(0, 100) + '...');
            }
          }
        }
        
        console.log(`✓ ${tableName}: ${successCount} successful, ${errorCount} errors`);
        
        // Get final count
        try {
          const result = await client.query(`SELECT COUNT(*) as count FROM "${tableName}"`);
          console.log(`  Final count: ${result.rows[0].count} records`);
        } catch (error) {
          console.log(`  Could not get count for ${tableName}`);
        }
      }
    }
    
    console.log('\n=== IMPORT SUMMARY ===');
    for (const tableName of tableNames) {
      try {
        const result = await client.query(`SELECT COUNT(*) as count FROM "${tableName}"`);
        console.log(`${tableName}: ${result.rows[0].count} records`);
      } catch (error) {
        console.log(`${tableName}: ERROR - ${error.message}`);
      }
    }
    
  } catch (error) {
    console.error('Import failed:', error);
  } finally {
    client.release();
    await pool.end();
  }
}

importComplete();