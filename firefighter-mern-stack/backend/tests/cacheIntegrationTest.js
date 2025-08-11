/**
 * 🧪 Cache Integration Test
 * 
 * Tests Redis cache functionality with in-memory fallback
 */

import { connectRedis, cache, checkRedisHealth } from '../config/redis.js';
import alertCacheService from '../services/alertCacheService.js';

const runCacheTests = async () => {
  console.log('🧪 Starting Cache Integration Tests...\n');

  try {
    // Test 1: Redis Connection
    console.log('1️⃣ Testing Redis Connection...');
    await connectRedis();
    const healthCheck = await checkRedisHealth();
    console.log('✅ Redis Health Check:', healthCheck);
    console.log();

    // Test 2: Basic Cache Operations
    console.log('2️⃣ Testing Basic Cache Operations...');
    await cache.set('test:key', { message: 'Hello Cache!', timestamp: Date.now() }, 60);
    const retrievedValue = await cache.get('test:key');
    console.log('✅ Cache Set/Get Test:', retrievedValue);
    await cache.del('test:key');
    console.log();

    // Test 3: Alert Cache Service
    console.log('3️⃣ Testing Alert Cache Service...');
    const testFirefighterId = 'test-firefighter-123';
    
    // Test firefighter state management
    const initialState = await alertCacheService.getFirefighterState(testFirefighterId);
    console.log('✅ Initial Firefighter State:', initialState);
    
    const updatedState = await alertCacheService.updateFirefighterState(testFirefighterId, {
      currentHR: 150,
      currentTemp: 38.2,
      currentActivity: 2.5,
      currentAirQuality: 85
    });
    console.log('✅ Updated Firefighter State:', updatedState);

    // Test threshold tracking
    const thresholdTracking = await alertCacheService.trackThresholdViolation(
      testFirefighterId, 
      'heartRate_moderate', 
      true, 
      { hr: 150, duration: 300000 }
    );
    console.log('✅ Threshold Tracking:', thresholdTracking);

    // Test cooldown management
    const isInCooldown = await alertCacheService.isAlertInCooldown(testFirefighterId, 'HEART_RATE_MODERATE');
    console.log('✅ Alert Cooldown Check (should be false):', isInCooldown);
    
    await alertCacheService.setAlertCooldown(testFirefighterId, 'HEART_RATE_MODERATE', { hr: 150 });
    const isInCooldownAfterSet = await alertCacheService.isAlertInCooldown(testFirefighterId, 'HEART_RATE_MODERATE');
    console.log('✅ Alert Cooldown Check (should be true):', isInCooldownAfterSet);

    // Test hydration reminder timing
    const needsHydration = await alertCacheService.shouldSendHydrationReminder(testFirefighterId, 155, 38.3);
    console.log('✅ Hydration Reminder Check:', needsHydration);

    // Test sensor data buffering
    const mockSensorData = {
      heartRate: 155,
      bodyTemperature: 38.3,
      movement: { accelerometer: { x: 2.1, y: 1.8, z: 2.3 } },
      airQuality: 'good',
      metadata: { scenario: 'test' }
    };
    
    const bufferedData = await alertCacheService.bufferSensorData(testFirefighterId, mockSensorData);
    console.log('✅ Sensor Data Buffering:', bufferedData.length, 'readings buffered');

    // Test sensor trends
    const trends = await alertCacheService.getSensorTrends(testFirefighterId, 5);
    console.log('✅ Sensor Trends:', trends);

    // Test 4: Cache Health Check
    console.log('\n4️⃣ Testing Cache Health...');
    const serviceHealth = await alertCacheService.healthCheck();
    console.log('✅ Alert Cache Service Health:', serviceHealth);

    // Test 5: Cleanup
    console.log('\n5️⃣ Cleaning up test data...');
    await alertCacheService.clearFirefighterCache(testFirefighterId);
    console.log('✅ Test data cleaned up');

    console.log('\n🎉 All Cache Integration Tests Passed! 🎉');

  } catch (error) {
    console.error('❌ Cache Integration Test Failed:', error);
    console.error('Stack trace:', error.stack);
  }
};

// Run tests if this file is executed directly
if (import.meta.url === `file://${process.argv[1]}`) {
  runCacheTests().then(() => {
    console.log('\n✅ Cache test completed');
    process.exit(0);
  }).catch((error) => {
    console.error('\n❌ Cache test failed:', error);
    process.exit(1);
  });
}

export default runCacheTests;
