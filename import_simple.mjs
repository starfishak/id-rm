#!/usr/bin/env node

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

async function importSimple() {
  const client = await pool.connect();
  
  try {
    // Create legacy_events table with correct structure
    await client.query(`
      DROP TABLE IF EXISTS legacy_events CASCADE;
      CREATE TABLE legacy_events (
        id SERIAL PRIMARY KEY,
        name VARCHAR(64) NOT NULL,
        archived SMALLINT NOT NULL DEFAULT 0,
        "regClosed" TIMESTAMP,
        "totalLayoverHours" INTEGER NOT NULL DEFAULT 0
      );
    `);
    
    // Insert events data manually (from the MySQL dump)
    const eventsData = [
      [1,'Iron Dog 2014 Pro Class',0,null,0],
      [2,'Iron Dog 2014 Trail Class',0,null,0],
      [4,'Iron Dog 2015 Pro Class',0,'2014-11-26 00:00:00',40],
      [5,'Iron Dog 2015 Trail Class',0,'2014-11-26 00:00:00',90],
      [6,'Iron Dog 2016 Pro Class',0,'2016-02-17 00:00:00',40],
      [7,'Iron Dog 2016 Recreational Class',0,'2016-01-29 00:00:00',90],
      [9,'Iron Dog 2017 Pro Class',0,'2017-05-19 00:00:00',40],
      [10,'Iron Dog 2018 Pro Class',0,'2018-02-12 00:00:00',58],
      [11,'Iron Dog 2018 Trail Class',0,'2018-02-12 00:00:00',90],
      [12,'Iron Dog 2019 Pro Class',0,'2019-04-15 00:00:00',50],
      [13,'Iron Dog 2019 Trail Class',0,'2019-04-15 00:00:00',90],
      [16,'Iron Dog 2020 Trail Class',0,'2019-12-01 00:00:00',90],
      [17,'Iron Dog 2020 Pro Class',0,'2020-03-01 00:00:00',50],
      [18,'2021 Pro Class',0,'2021-01-05 00:00:00',100],
      [19,'2021 Expedition Class',0,'2021-02-04 00:00:00',100],
      [23,'Iron Dog 2022 Expedition Class',0,'2022-02-08 00:00:00',1000],
      [24,'Iron Dog 2022 Pro Class',0,'2021-12-07 00:00:00',100],
      [25,'Iron Dog 2023 Expedition Class',0,'2023-03-02 00:00:00',10],
      [26,'Iron Dog Pro Class 2023',0,'2022-12-15 00:00:00',1],
      [27,'Iron Dog Pro Class 2024',0,'2023-12-23 00:00:00',90],
      [28,'Iron Dog Expedition Class 2024',0,'2024-02-09 00:00:00',40],
      [29,'Iron Dog Expedition Class 2024 Test',0,'2024-10-09 00:00:00',40],
      [30,'2025 TESTING RACE',0,'2024-09-01 00:00:00',40]
    ];
    
    for (const event of eventsData) {
      await client.query(
        'INSERT INTO legacy_events (id, name, archived, "regClosed", "totalLayoverHours") VALUES ($1, $2, $3, $4, $5)',
        event
      );
    }
    
    // Reset the sequence
    await client.query('SELECT setval(\'legacy_events_id_seq\', (SELECT MAX(id) FROM legacy_events))');
    
    console.log('Events imported successfully!');
    
    // Create equipment makes table
    await client.query(`
      DROP TABLE IF EXISTS legacy_equipmentmakes CASCADE;
      CREATE TABLE legacy_equipmentmakes (
        id SERIAL PRIMARY KEY,
        name VARCHAR(64) NOT NULL
      );
    `);
    
    const equipmentData = [
      [1,'Arctic Cat'],
      [2,'Polaris'],
      [3,'Ski-Doo'],
      [4,'Yamaha']
    ];
    
    for (const equipment of equipmentData) {
      await client.query(
        'INSERT INTO legacy_equipmentmakes (id, name) VALUES ($1, $2)',
        equipment
      );
    }
    
    console.log('Equipment makes imported successfully!');
    
    // Show summary
    const eventsCount = await client.query('SELECT COUNT(*) FROM legacy_events');
    const equipmentCount = await client.query('SELECT COUNT(*) FROM legacy_equipmentmakes');
    
    console.log(`Imported ${eventsCount.rows[0].count} events`);
    console.log(`Imported ${equipmentCount.rows[0].count} equipment makes`);
    
    console.log('\\nSample events:');
    const sampleEvents = await client.query('SELECT id, name, archived FROM legacy_events LIMIT 5');
    sampleEvents.rows.forEach(row => {
      console.log(`${row.id}: ${row.name} (archived: ${row.archived})`);
    });
    
  } catch (error) {
    console.error('Import failed:', error);
  } finally {
    client.release();
    await pool.end();
  }
}

importSimple();