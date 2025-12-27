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

// Create legacy tables that match the MySQL structure
const createLegacyTables = async (client) => {
  const legacyTables = [
    `CREATE TABLE IF NOT EXISTS legacy_checkpointactions (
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
    
    `CREATE TABLE IF NOT EXISTS legacy_checkpoints (
      id SERIAL PRIMARY KEY,
      "legId" INTEGER NOT NULL,
      "checkpointNumber" SMALLINT NOT NULL,
      name VARCHAR(64) NOT NULL,
      latitude DECIMAL(8,6),
      longitude DECIMAL(9,6)
    )`,
    
    `CREATE TABLE IF NOT EXISTS legacy_equipmentmakes (
      id SERIAL PRIMARY KEY,
      name VARCHAR(64) NOT NULL
    )`,
    
    `CREATE TABLE IF NOT EXISTS legacy_events (
      id SERIAL PRIMARY KEY,
      name VARCHAR(64) NOT NULL,
      archived SMALLINT NOT NULL DEFAULT 0,
      "startDate" DATE,
      "endDate" DATE,
      description TEXT,
      "raceResultsLastUpdated" TIMESTAMP,
      "raceResultsLastUpdateUserId" VARCHAR(32),
      "lastUpdateUserId" VARCHAR(32) NOT NULL,
      "lastUpdateTimestamp" TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    )`,
    
    `CREATE TABLE IF NOT EXISTS legacy_legs (
      id SERIAL PRIMARY KEY,
      "eventId" INTEGER NOT NULL,
      "sortOrder" SMALLINT NOT NULL,
      name VARCHAR(64) NOT NULL,
      "startCheckpointId" INTEGER NOT NULL,
      "endCheckpointId" INTEGER NOT NULL,
      miles DECIMAL(5,2)
    )`,
    
    `CREATE TABLE IF NOT EXISTS legacy_participants (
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
    
    `CREATE TABLE IF NOT EXISTS legacy_teams (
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
    )`
  ];

  for (const sql of legacyTables) {
    try {
      await client.query(sql);
      console.log(`Created legacy table: ${sql.match(/legacy_\w+/)[0]}`);
    } catch (error) {
      console.error(`Error creating table: ${error.message}`);
    }
  }
};

// Extract INSERT statements for a specific table
const extractInserts = (sqlContent, tableName) => {
  const regex = new RegExp(`INSERT INTO \`${tableName}\` VALUES[^;]*;`, 'gi');
  const matches = sqlContent.match(regex) || [];
  return matches;
};

// Convert MySQL INSERT to PostgreSQL format
const convertInsert = (insertSql, tableName) => {
  let converted = insertSql
    // Replace table name with legacy_ prefix and proper quoting
    .replace(new RegExp(`INSERT INTO \`${tableName}\``, 'i'), `INSERT INTO legacy_${tableName}`)
    // Handle MySQL's _binary prefix for strings
    .replace(/_binary\s+'([^']*)'/g, "'$1'")
    // Handle NULL values properly
    .replace(/,'',/g, ',NULL,')
    .replace(/^'',/g, 'NULL,')
    .replace(/,''$/g, ',NULL')
    // Handle MySQL date format
    .replace(/'0000-00-00'/g, 'NULL')
    .replace(/'0000-00-00 00:00:00'/g, 'NULL');
  
  return converted;
};

async function importLegacyData() {
  try {
    console.log('Reading MySQL backup file...');
    const sqlContent = fs.readFileSync('/Users/brice/Clients/Iron Dog/Code/race-management/db-backup/irondog_backup_07292025-1905.sql', 'utf8');
    
    const client = await pool.connect();
    
    try {
      console.log('Creating legacy tables...');
      await createLegacyTables(client);
      
      // Process specific tables we're interested in
      const tablesToImport = [
        'events',
        'participants', 
        'teams',
        'checkpoints',
        'legs',
        'checkpointactions',
        'equipmentmakes'
      ];
      
      for (const tableName of tablesToImport) {
        console.log(`Processing ${tableName}...`);
        
        // Clear existing data
        await client.query(`TRUNCATE TABLE legacy_${tableName} RESTART IDENTITY CASCADE`);
        
        const inserts = extractInserts(sqlContent, tableName);
        console.log(`Found ${inserts.length} INSERT statements for ${tableName}`);
        
        let successCount = 0;
        for (const insertSql of inserts) {
          try {
            const convertedSql = convertInsert(insertSql, tableName);
            await client.query(convertedSql);
            successCount++;
          } catch (error) {
            console.error(`Error importing ${tableName}: ${error.message.substring(0, 100)}...`);
            // Continue with next insert
          }
        }
        
        console.log(`Successfully imported ${successCount}/${inserts.length} records for ${tableName}`);
      }
      
      console.log('Legacy data import completed!');
      
      // Show summary
      for (const tableName of tablesToImport) {
        const result = await client.query(`SELECT COUNT(*) as count FROM legacy_${tableName}`);
        console.log(`legacy_${tableName}: ${result.rows[0].count} records`);
      }
      
    } finally {
      client.release();
    }
    
  } catch (error) {
    console.error('Import failed:', error);
  } finally {
    await pool.end();
  }
}

importLegacyData();