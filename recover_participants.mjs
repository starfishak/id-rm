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

async function fixParticipantsSchema(client) {
  console.log('Ensuring participants table has correct schema...');
  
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
  console.log('✓ Participants table schema ready');
}

// Advanced MySQL INSERT parser for complex embedded data
function parseComplexMySQLInsert(insertStatement) {
  console.log('Parsing complex MySQL INSERT statement...');
  
  // Find the VALUES clause
  const valuesIndex = insertStatement.indexOf('VALUES ');
  if (valuesIndex === -1) {
    throw new Error('No VALUES clause found');
  }
  
  const valuesString = insertStatement.substring(valuesIndex + 7);
  const rows = [];
  
  let i = 0;
  let currentRow = '';
  let parenDepth = 0;
  let inSingleQuote = false;
  let inDoubleQuote = false;
  let escapeNext = false;
  
  while (i < valuesString.length) {
    const char = valuesString[i];
    const nextChar = valuesString[i + 1];
    
    // Handle escaping
    if (escapeNext) {
      currentRow += char;
      escapeNext = false;
      i++;
      continue;
    }
    
    if (char === '\\') {
      escapeNext = true;
      currentRow += char;
      i++;
      continue;
    }
    
    // Handle quotes
    if (char === "'" && !inDoubleQuote) {
      inSingleQuote = !inSingleQuote;
      currentRow += char;
    } else if (char === '"' && !inSingleQuote) {
      inDoubleQuote = !inDoubleQuote;
      currentRow += char;
    } else if (!inSingleQuote && !inDoubleQuote) {
      // Only process structural characters when not in quotes
      if (char === '(') {
        parenDepth++;
        if (parenDepth === 1) {
          currentRow = ''; // Start new row
        } else {
          currentRow += char;
        }
      } else if (char === ')') {
        parenDepth--;
        if (parenDepth === 0) {
          // End of row
          if (currentRow.trim()) {
            rows.push(currentRow.trim());
          }
          currentRow = '';
        } else {
          currentRow += char;
        }
      } else if (char === ',' && parenDepth === 0) {
        // Skip comma between rows
      } else {
        currentRow += char;
      }
    } else {
      currentRow += char;
    }
    
    i++;
  }
  
  console.log(`Parsed ${rows.length} participant rows from complex INSERT`);
  return rows;
}

// Parse individual row values with advanced handling
function parseRowValues(rowString) {
  const values = [];
  let current = '';
  let inSingleQuote = false;
  let inDoubleQuote = false;
  let escapeNext = false;
  
  for (let i = 0; i < rowString.length; i++) {
    const char = rowString[i];
    
    if (escapeNext) {
      current += char;
      escapeNext = false;
      continue;
    }
    
    if (char === '\\') {
      escapeNext = true;
      current += char;
      continue;
    }
    
    if (char === "'" && !inDoubleQuote) {
      inSingleQuote = !inSingleQuote;
      current += char;
    } else if (char === '"' && !inSingleQuote) {
      inDoubleQuote = !inDoubleQuote;
      current += char;
    } else if (char === ',' && !inSingleQuote && !inDoubleQuote) {
      values.push(current.trim());
      current = '';
    } else {
      current += char;
    }
  }
  
  if (current.trim()) {
    values.push(current.trim());
  }
  
  // Clean and process values
  return values.map(val => {
    val = val.trim();
    
    if (val === 'NULL') return null;
    if (val === '') return null;
    
    // Remove outer quotes and unescape
    if ((val.startsWith("'") && val.endsWith("'")) || 
        (val.startsWith('"') && val.endsWith('"'))) {
      val = val.slice(1, -1);
      
      // Unescape common patterns
      val = val.replace(/\\'/g, "'")
               .replace(/\\"/g, '"')
               .replace(/\\n/g, '\n')
               .replace(/\\r/g, '\r')
               .replace(/\\t/g, '\t')
               .replace(/\\\\/g, '\\');
      
      // Handle HTML entities
      val = val.replace(/&rsquo;/g, "'")
               .replace(/&#039;/g, "'")
               .replace(/&quot;/g, '"')
               .replace(/&amp;/g, '&')
               .replace(/&lt;/g, '<')
               .replace(/&gt;/g, '>');
    }
    
    // Handle special date formats
    if (val === '0000-00-00' || val === '0000-00-00 00:00:00') {
      return null;
    }
    
    return val;
  });
}

async function recoverParticipantData() {
  const client = await pool.connect();
  
  try {
    console.log('🔍 Reading MySQL backup file...');
    const sqlContent = fs.readFileSync('/Users/brice/Clients/Iron Dog/Code/race-management/db-backup/irondog_backup_07292025-1905.sql', 'utf8');
    
    await fixParticipantsSchema(client);
    
    console.log('🔍 Searching for participant INSERT statement...');
    
    // Find the massive participant INSERT statement - it's one huge multi-line statement
    console.log('Looking for the massive multi-line INSERT statement...');
    
    // Find start of participants INSERT
    const insertStart = sqlContent.indexOf('INSERT INTO `participants` VALUES');
    if (insertStart === -1) {
      console.error('❌ No participant INSERT statement found');
      return;
    }
    
    // Find the end by looking for the semicolon that ends the statement
    let insertEnd = insertStart;
    let parenDepth = 0;
    let inQuote = false;
    let escapeNext = false;
    
    for (let i = insertStart; i < sqlContent.length; i++) {
      const char = sqlContent[i];
      const nextChar = sqlContent[i + 1];
      
      if (escapeNext) {
        escapeNext = false;
        continue;
      }
      
      if (char === '\\') {
        escapeNext = true;
        continue;
      }
      
      if (char === "'" && !escapeNext) {
        inQuote = !inQuote;
      }
      
      if (!inQuote) {
        if (char === '(') parenDepth++;
        if (char === ')') parenDepth--;
        
        if (char === ';' && parenDepth === 0) {
          insertEnd = i;
          break;
        }
      }
    }
    
    const massiveInsertStatement = sqlContent.substring(insertStart, insertEnd + 1);
    console.log(`Found massive INSERT statement: ${massiveInsertStatement.length.toLocaleString()} characters`);
    
    const matches = [massiveInsertStatement];
    
    if (!matches || matches.length === 0) {
      console.error('❌ No participant INSERT statements found');
      return;
    }
    
    console.log(`Found ${matches.length} participant INSERT statement(s)`);
    
    let totalSuccess = 0;
    let totalErrors = 0;
    
    for (const [index, insertStatement] of matches.entries()) {
      console.log(`\n📊 Processing INSERT statement ${index + 1}...`);
      console.log(`Statement length: ${insertStatement.length.toLocaleString()} characters`);
      
      try {
        const rows = parseComplexMySQLInsert(insertStatement);
        console.log(`Parsed ${rows.length} participant records`);
        
        let batchSuccess = 0;
        let batchErrors = 0;
        
        // Process in smaller batches to avoid memory issues
        const batchSize = 50;
        for (let i = 0; i < rows.length; i += batchSize) {
          const batch = rows.slice(i, i + batchSize);
          console.log(`Processing batch ${Math.floor(i/batchSize) + 1}/${Math.ceil(rows.length/batchSize)} (${batch.length} records)...`);
          
          for (const rowString of batch) {
            try {
              const values = parseRowValues(rowString);
              
              // Ensure we have the expected 30 columns
              if (values.length !== 30) {
                throw new Error(`Expected 30 columns, got ${values.length}`);
              }
              
              const placeholders = values.map((_, i) => `$${i + 1}`).join(', ');
              const sql = `INSERT INTO participants VALUES (${placeholders})`;
              
              await client.query(sql, values);
              batchSuccess++;
              totalSuccess++;
              
              // Progress indicator
              if (totalSuccess % 100 === 0) {
                console.log(`✓ Imported ${totalSuccess} participants...`);
              }
              
            } catch (error) {
              batchErrors++;
              totalErrors++;
              
              if (batchErrors <= 5) {
                console.error(`Row error: ${error.message.substring(0, 100)}`);
                if (batchErrors === 1) {
                  console.log(`Sample problematic row: ${rowString.substring(0, 200)}...`);
                }
              }
            }
          }
        }
        
        console.log(`✓ Batch ${index + 1}: ${batchSuccess} successful, ${batchErrors} errors`);
        
      } catch (error) {
        console.error(`❌ Failed to process INSERT statement ${index + 1}:`, error.message);
        totalErrors++;
      }
    }
    
    // Final verification
    const result = await client.query('SELECT COUNT(*) as count FROM participants');
    const participantCount = parseInt(result.rows[0].count);
    
    console.log(`\n🎉 PARTICIPANT RECOVERY COMPLETE!`);
    console.log(`📊 Final Results:`);
    console.log(`   - Successfully imported: ${totalSuccess.toLocaleString()} participants`);
    console.log(`   - Errors encountered: ${totalErrors.toLocaleString()}`);
    console.log(`   - Total in database: ${participantCount.toLocaleString()} participants`);
    
    if (participantCount > 500) {
      console.log(`✅ SUCCESS: Recovered substantial participant data!`);
    } else {
      console.log(`⚠️  WARNING: Only ${participantCount} participants recovered - may need further investigation`);
    }
    
    // Show sample participants
    const samples = await client.query('SELECT "firstName", "lastName", email FROM participants LIMIT 5');
    console.log(`\n👥 Sample participants:`);
    samples.rows.forEach(p => {
      console.log(`   - ${p.firstName} ${p.lastName} (${p.email})`);
    });
    
  } catch (error) {
    console.error('❌ Participant recovery failed:', error);
  } finally {
    client.release();
    await pool.end();
  }
}

recoverParticipantData();