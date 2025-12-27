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

async function convertAndImport() {
  try {
    console.log('Reading MySQL backup file...');
    const sqlContent = fs.readFileSync('/Users/brice/Clients/Iron Dog/Code/race-management/db-backup/irondog_backup_07292025-1905.sql', 'utf8');
    
    console.log('Converting MySQL syntax to PostgreSQL...');
    
    // Basic MySQL to PostgreSQL conversion
    let convertedSQL = sqlContent
      // Remove MySQL-specific comments and commands
      .replace(/\/\*![0-9]+\s.*?\*\/;?/g, '')
      .replace(/\/\*![0-9]+\s.*?\*\//g, '')
      .replace(/SET\s+@.*?;/g, '')
      .replace(/SET\s+@@.*?;/g, '')
      
      // Remove MySQL-specific database creation
      .replace(/CREATE DATABASE.*?;/g, '')
      .replace(/USE\s+`.*?`;/g, '')
      
      // Convert table syntax
      .replace(/`([^`]+)`/g, '"$1"')  // Replace backticks with double quotes
      .replace(/ENGINE=InnoDB\s*/g, '')
      .replace(/AUTO_INCREMENT=\d+\s*/g, '')
      .replace(/DEFAULT CHARSET=\w+\s*/g, '')
      .replace(/COLLATE=\w+\s*/g, '')
      .replace(/DEFAULT ENCRYPTION='N'\s*/g, '')
      
      // Convert data types
      .replace(/int\s+unsigned/g, 'integer')
      .replace(/int unsigned/g, 'integer')
      .replace(/tinyint\s+unsigned/g, 'smallint')
      .replace(/tinyint unsigned/g, 'smallint')
      .replace(/datetime/g, 'timestamp')
      .replace(/AUTO_INCREMENT/g, 'SERIAL')
      
      // Convert CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
      .replace(/timestamp\s+NOT\s+NULL\s+DEFAULT\s+CURRENT_TIMESTAMP\s+ON\s+UPDATE\s+CURRENT_TIMESTAMP/g, 'timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP')
      
      // Handle INSERT statements
      .replace(/INSERT INTO `([^`]+)`/g, 'INSERT INTO "$1"')
      
      // Remove LOCK/UNLOCK TABLES
      .replace(/LOCK TABLES.*?;/g, '')
      .replace(/UNLOCK TABLES;/g, '')
      
      // Handle charset settings
      .replace(/\/\*!40101 SET @saved_cs_client.*?\*\//g, '')
      .replace(/\/\*!50503 SET character_set_client.*?\*\//g, '')
      .replace(/\/\*!40101 SET character_set_client.*?\*\//g, '');

    // Split into individual statements
    const statements = convertedSQL.split(';').filter(stmt => stmt.trim().length > 0);
    
    console.log(`Processing ${statements.length} SQL statements...`);
    
    const client = await pool.connect();
    
    try {
      // Process each statement
      for (let i = 0; i < statements.length; i++) {
        const statement = statements[i].trim();
        if (!statement) continue;
        
        // Skip empty statements and comments
        if (statement.startsWith('--') || statement.startsWith('/*')) continue;
        
        try {
          // Handle DROP TABLE statements - ignore if table doesn't exist
          if (statement.toUpperCase().startsWith('DROP TABLE')) {
            const modifiedStatement = statement.replace('DROP TABLE IF EXISTS', 'DROP TABLE IF EXISTS').replace('DROP TABLE "', 'DROP TABLE IF EXISTS "');
            await client.query(modifiedStatement);
            console.log(`Executed: ${statement.substring(0, 50)}...`);
          }
          // Handle CREATE TABLE statements
          else if (statement.toUpperCase().startsWith('CREATE TABLE')) {
            await client.query(statement);
            console.log(`Created table: ${statement.substring(0, 50)}...`);
          }
          // Handle INSERT statements
          else if (statement.toUpperCase().startsWith('INSERT INTO')) {
            await client.query(statement);
            if (i % 100 === 0) {
              console.log(`Processed ${i} statements...`);
            }
          }
          // Handle other statements
          else {
            await client.query(statement);
          }
        } catch (error) {
          console.error(`Error executing statement ${i + 1}:`, error.message);
          console.error(`Statement: ${statement.substring(0, 100)}...`);
          // Continue with next statement
        }
      }
      
      console.log('Import completed successfully!');
      
    } finally {
      client.release();
    }
    
  } catch (error) {
    console.error('Import failed:', error);
  } finally {
    await pool.end();
  }
}

convertAndImport();