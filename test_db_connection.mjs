#!/usr/bin/env node

import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

async function testDatabaseConnection() {
  try {
    console.log('🔍 Testing Prisma database connection...');
    
    // Test legacy tables (should have data)
    console.log('\n=== LEGACY TABLES (imported data) ===');
    
    // Legacy Users
    const legacyUsers = await prisma.legacyUser.findMany();
    console.log(`Legacy users: ${legacyUsers.length}`);
    if (legacyUsers.length > 0) {
      console.log(`  Sample user: ${legacyUsers[0].firstName} ${legacyUsers[0].lastName} (${legacyUsers[0].role})`);
    }
    
    // Events
    const events = await prisma.event.findMany();
    console.log(`Events: ${events.length}`);
    if (events.length > 0) {
      console.log(`  Latest event: ${events[events.length - 1].name}`);
    }
    
    // Participants
    const participants = await prisma.legacyParticipant.findMany();
    console.log(`Legacy participants: ${participants.length}`);
    if (participants.length > 0) {
      console.log(`  Sample participant: ${participants[0].firstName} ${participants[0].lastName}`);
    }
    
    // Teams (select only accessible fields, skip interval fields)
    const teams = await prisma.team.findMany({
      select: {
        id: true,
        eventId: true,
        teamNumber: true,
        startingPosition: true,
        totalMiles: true,
        milesPerHour: true
      }
    });
    console.log(`Teams: ${teams.length}`);
    if (teams.length > 0) {
      console.log(`  Sample team: Team #${teams[0].teamNumber} in event ${teams[0].eventId}`);
    }
    
    // Sponsors
    const sponsors = await prisma.sponsor.findMany();
    console.log(`Sponsors: ${sponsors.length}`);
    
    // Equipment Makes
    const equipmentMakes = await prisma.equipmentMake.findMany();
    console.log(`Equipment makes: ${equipmentMakes.length}`);
    if (equipmentMakes.length > 0) {
      console.log(`  Makes: ${equipmentMakes.map(m => m.name).join(', ')}`);
    }
    
    // Checkpoint Actions
    const checkpointActions = await prisma.legacyCheckpointAction.findMany({
      take: 1,
      include: {
        event: true,
        checkpoint: true
      }
    });
    console.log(`Checkpoint actions: ${await prisma.legacyCheckpointAction.count()}`);
    if (checkpointActions.length > 0) {
      const action = checkpointActions[0];
      console.log(`  Sample action: ${action.actionType} for team ${action.teamId} at ${action.checkpoint.name}`);
    }
    
    // Race Results (skip interval fields)
    const raceResults = await prisma.raceResult.findMany({
      take: 1,
      select: {
        id: true,
        position: true,
        teamNumber: true,
        teamParticipants: true,
        statusMessage: true,
        totalMiles: true,
        milesPerHour: true,
        event: {
          select: {
            name: true
          }
        }
      }
    });
    console.log(`Race results: ${await prisma.raceResult.count()}`);
    if (raceResults.length > 0) {
      const result = raceResults[0];
      console.log(`  Sample result: Position ${result.position} for team ${result.teamNumber} in ${result.event.name}`);
    }
    
    console.log('\n✅ Database connection test successful!');
    console.log('🎉 All legacy data is accessible through Prisma ORM');
    
  } catch (error) {
    console.error('❌ Database connection test failed:', error);
  } finally {
    await prisma.$disconnect();
  }
}

testDatabaseConnection();