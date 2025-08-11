/**
 * 🚨 Alert Cache Service with Redis + In-Memory Fallback
 * 
 * Manages alert state, sensor data tracking, and threshold monitoring
 * Implements sophisticated caching for real-time firefighter monitoring
 */

import { cache } from '../config/redis.js';

class AlertCacheService {
  constructor() {
    // In-memory fallback storage
    this.memoryStore = new Map();
    this.memoryTTL = new Map(); // Tracks expiration times
    this.initialized = false;

    // Cache key prefixes
    this.KEYS = {
      FIREFIGHTER_STATE: 'ff:state:',
      ALERT_HISTORY: 'ff:alerts:',
      THRESHOLD_TRACKING: 'ff:thresholds:',
      HYDRATION_TIMER: 'ff:hydration:',
      INACTIVITY_TIMER: 'ff:inactivity:',
      EQUIPMENT_HISTORY: 'ff:equipment:',
      SENSOR_BUFFER: 'ff:sensors:',
      ALERT_COOLDOWN: 'alert:cooldown:'
    };

    // Initialize cache service with status
    setTimeout(() => this.init(), 1000); // Delay to let Redis finish connecting

    // Default TTL values (in seconds)
    this.TTL = {
      FIREFIGHTER_STATE: 300,     // 5 minutes
      ALERT_HISTORY: 3600,        // 1 hour
      THRESHOLD_TRACKING: 3600,   // 1 hour (longer than longest sustained window + buffer)
      HYDRATION_TIMER: 900,       // 15 minutes
      INACTIVITY_TIMER: 180,      // 3 minutes
      EQUIPMENT_HISTORY: 7200,    // 2 hours
      SENSOR_BUFFER: 600,         // 10 minutes
      ALERT_COOLDOWN: 300         // 5 minutes
    };

    // Alert cooldown periods (in milliseconds)
    this.COOLDOWNS = {
      HEART_RATE_MODERATE: 5 * 60 * 1000,    // 5 minutes
      HEART_RATE_HIGH: 3 * 60 * 1000,        // 3 minutes
      HEART_RATE_CRITICAL: 1 * 60 * 1000,    // 1 minute
      TEMPERATURE_MODERATE: 5 * 60 * 1000,   // 5 minutes
      TEMPERATURE_HIGH: 3 * 60 * 1000,       // 3 minutes
      TEMPERATURE_CRITICAL: 1 * 60 * 1000,   // 1 minute
      FALL_DETECTED: 30 * 1000,              // 30 seconds
      INACTIVITY_DETECTED: 2 * 60 * 1000,    // 2 minutes
      HELMET_OFF: 1 * 60 * 1000,             // 1 minute
      SEVERE_HEAT: 1 * 60 * 1000,            // 1 minute
      ENVIRONMENTAL_HAZARD: 2 * 60 * 1000,   // 2 minutes
      HYDRATION_REMINDER: 15 * 60 * 1000,    // 15 minutes
      SCBA_MALFUNCTION: 30 * 1000            // 30 seconds
    };

    // Periodic cleanup of expired memory entries
    this.startMemoryCleanup();
  }

  // Cache wrapper with Redis + In-Memory fallback
  async cacheGet(key) {
    try {
      // Try Redis first
      const redisResult = await cache.get(key);
      if (redisResult !== null && redisResult !== undefined) {
        return redisResult;
      }
    } catch (error) {
      console.warn(`Redis GET failed for key ${key}, falling back to memory:`, error.message);
    }

    // Fallback to memory
    const memoryItem = this.memoryStore.get(key);
    if (memoryItem) {
      const ttlExpiry = this.memoryTTL.get(key);
      if (!ttlExpiry || Date.now() < ttlExpiry) {
        return memoryItem;
      } else {
        // Expired, clean up
        this.memoryStore.delete(key);
        this.memoryTTL.delete(key);
      }
    }
    
    return null;
  }

  async cacheSet(key, value, ttlSeconds = 300) {
    const now = Date.now();
    const expiryTime = now + (ttlSeconds * 1000);

    try {
      // Try Redis first
      await cache.set(key, value, ttlSeconds);
      
      // Also store in memory as backup
      this.memoryStore.set(key, value);
      this.memoryTTL.set(key, expiryTime);
      
      return true;
    } catch (error) {
      console.warn(`Redis SET failed for key ${key}, using memory only:`, error.message);
      
      // Use memory as primary storage
      this.memoryStore.set(key, value);
      this.memoryTTL.set(key, expiryTime);
      
      return true;
    }
  }

  async cacheDel(key) {
    let redisSuccess = false;
    let memorySuccess = false;

    try {
      await cache.del(key);
      redisSuccess = true;
    } catch (error) {
      console.warn(`Redis DEL failed for key ${key}:`, error.message);
    }

    // Always clean from memory
    memorySuccess = this.memoryStore.delete(key);
    this.memoryTTL.delete(key);

    return redisSuccess || memorySuccess;
  }

  async cacheKeys(pattern = '*') {
    let redisKeys = [];
    let memoryKeys = [];

    try {
      redisKeys = await cache.keys(pattern) || [];
    } catch (error) {
      console.warn(`Redis KEYS failed for pattern ${pattern}:`, error.message);
    }

    // Get keys from memory
    for (const key of this.memoryStore.keys()) {
      // Simple pattern matching
      if (pattern === '*' || key.includes(pattern.replace(/\*/g, ''))) {
        // Check if not expired
        const ttlExpiry = this.memoryTTL.get(key);
        if (!ttlExpiry || Date.now() < ttlExpiry) {
          memoryKeys.push(key);
        }
      }
    }

    // Combine and deduplicate
    const allKeys = [...new Set([...redisKeys, ...memoryKeys])];
    return allKeys;
  }

  async cacheExists(key) {
    try {
      const redisExists = await cache.exists(key);
      if (redisExists) return true;
    } catch (error) {
      console.warn(`Redis EXISTS failed for key ${key}:`, error.message);
    }

    // Check memory
    const memoryItem = this.memoryStore.get(key);
    if (memoryItem) {
      const ttlExpiry = this.memoryTTL.get(key);
      if (!ttlExpiry || Date.now() < ttlExpiry) {
        return true;
      } else {
        // Expired, clean up
        this.memoryStore.delete(key);
        this.memoryTTL.delete(key);
      }
    }

    return false;
  }

  async cacheFlush() {
    let redisSuccess = false;

    try {
      await cache.flush();
      redisSuccess = true;
    } catch (error) {
      console.warn('Redis FLUSH failed:', error.message);
    }

    // Always clear memory
    this.memoryStore.clear();
    this.memoryTTL.clear();

    return redisSuccess;
  }

  // Start periodic cleanup of expired memory entries
  startMemoryCleanup() {
    setInterval(() => {
      const now = Date.now();
      const expiredKeys = [];

      for (const [key, expiryTime] of this.memoryTTL.entries()) {
        if (expiryTime && now >= expiryTime) {
          expiredKeys.push(key);
        }
      }

      for (const key of expiredKeys) {
        this.memoryStore.delete(key);
        this.memoryTTL.delete(key);
      }

      if (expiredKeys.length > 0) {
        console.log(`🧹 Cleaned up ${expiredKeys.length} expired memory cache entries`);
      }
    }, 60000); // Run every minute
  }

  // Get firefighter current state from cache
  async getFirefighterState(firefighterId) {
    try {
      const key = `${this.KEYS.FIREFIGHTER_STATE}${firefighterId}`;
      const state = await this.cacheGet(key);
      
      return state || {
        firefighterId,
        lastUpdate: Date.now(),
        currentHR: 70,
        currentTemp: 37.0,
        currentActivity: 1.0,
        currentAirQuality: 100,
        consecutiveHighHR: 0,
        consecutiveHighTemp: 0,
        consecutiveInactivity: 0,
        lastHydrationReminder: 0,
        alertCounts: {
          heartRate: 0,
          temperature: 0,
          movement: 0,
          environmental: 0,
          equipment: 0
        }
      };
    } catch (error) {
      console.error('Error getting firefighter state:', error);
      return null;
    }
  }

  // Update firefighter state in cache
  async updateFirefighterState(firefighterId, stateUpdate) {
    try {
      const key = `${this.KEYS.FIREFIGHTER_STATE}${firefighterId}`;
      const currentState = await this.getFirefighterState(firefighterId);
      
      const newState = {
        ...currentState,
        ...stateUpdate,
        lastUpdate: Date.now()
      };

      await this.cacheSet(key, newState, this.TTL.FIREFIGHTER_STATE);
      return newState;
    } catch (error) {
      console.error('Error updating firefighter state:', error);
      return null;
    }
  }

  // Check if alert is in cooldown period
  async isAlertInCooldown(firefighterId, alertType) {
    try {
      const key = `${this.KEYS.ALERT_COOLDOWN}${firefighterId}:${alertType}`;
      const lastAlert = await this.cacheGet(key);
      
      if (!lastAlert) return false;
      
      const cooldownPeriod = this.COOLDOWNS[alertType] || 300000; // Default 5 minutes
      const timeSinceLastAlert = Date.now() - lastAlert.timestamp;
      
      return timeSinceLastAlert < cooldownPeriod;
    } catch (error) {
      console.error('Error checking alert cooldown:', error);
      return false;
    }
  }

  // Set alert cooldown
  async setAlertCooldown(firefighterId, alertType, alertData = {}) {
    try {
      const key = `${this.KEYS.ALERT_COOLDOWN}${firefighterId}:${alertType}`;
      const cooldownData = {
        timestamp: Date.now(),
        alertType,
        firefighterId,
        ...alertData
      };
      
      const cooldownSeconds = Math.ceil((this.COOLDOWNS[alertType] || 300000) / 1000);
      await this.cacheSet(key, cooldownData, cooldownSeconds);
      
      return true;
    } catch (error) {
      console.error('Error setting alert cooldown:', error);
      return false;
    }
  }

  // Track threshold violations for duration-based alerts
  async trackThresholdViolation(firefighterId, thresholdType, isViolation, metadata = {}) {
    try {
      const key = `${this.KEYS.THRESHOLD_TRACKING}${firefighterId}:${thresholdType}`;
      const tracking = await this.cacheGet(key) || {
        startTime: null,
        consecutive: 0,
        violations: [],
        lastCheck: Date.now()
      };

      const now = Date.now();
      
      if (isViolation) {
        if (!tracking.startTime) {
          tracking.startTime = now;
          tracking.consecutive = 1;
        } else {
          tracking.consecutive++;
        }
        
        tracking.violations.push({
          timestamp: now,
          metadata
        });
        
        // Keep only last 10 violations
        if (tracking.violations.length > 10) {
          tracking.violations = tracking.violations.slice(-10);
        }
      } else {
        // Reset tracking if no violation
        tracking.startTime = null;
        tracking.consecutive = 0;
      }
      
      tracking.lastCheck = now;
      await this.cacheSet(key, tracking, this.TTL.THRESHOLD_TRACKING);
      
      return tracking;
    } catch (error) {
      console.error('Error tracking threshold violation:', error);
      return null;
    }
  }

  // Get threshold violation duration
  async getThresholdViolationDuration(firefighterId, thresholdType) {
    try {
      const key = `${this.KEYS.THRESHOLD_TRACKING}${firefighterId}:${thresholdType}`;
      const tracking = await this.cacheGet(key);
      
      if (!tracking || !tracking.startTime) {
        return 0;
      }
      
      return Date.now() - tracking.startTime;
    } catch (error) {
      console.error('Error getting threshold violation duration:', error);
      return 0;
    }
  }

  // Check hydration reminder timing
  async shouldSendHydrationReminder(firefighterId, currentHR, currentTemp) {
    try {
      // Check if hydration reminder conditions are met
      const needsReminder = currentHR >= 150 || currentTemp >= 38.0;
      if (!needsReminder) return false;

      const key = `${this.KEYS.HYDRATION_TIMER}${firefighterId}`;
      const lastReminder = await this.cacheGet(key);
      
      const now = Date.now();
      const fifteenMinutes = 15 * 60 * 1000;
      
      if (!lastReminder || (now - lastReminder.timestamp) >= fifteenMinutes) {
        // Update last reminder time
        await this.cacheSet(key, { timestamp: now, hr: currentHR, temp: currentTemp }, this.TTL.HYDRATION_TIMER);
        return true;
      }
      
      return false;
    } catch (error) {
      console.error('Error checking hydration reminder:', error);
      return false;
    }
  }

  // Track inactivity for detection
  async trackInactivity(firefighterId, accelerationLevel) {
    try {
      const key = `${this.KEYS.INACTIVITY_TIMER}${firefighterId}`;
      const tracking = await this.cacheGet(key) || {
        startTime: null,
        consecutive: 0,
        readings: []
      };

      const now = Date.now();
      // Fixed: inactivity is just acceleration < 0.2g (including 0)
      const isInactive = accelerationLevel < 0.2;
      
      console.log(`🔍 DEBUG: trackInactivity - firefighter: ${firefighterId}, acceleration: ${accelerationLevel}g, isInactive: ${isInactive}, startTime: ${tracking.startTime}`);
      
      if (isInactive) {
        if (!tracking.startTime) {
          tracking.startTime = now;
          console.log(`🚫 DEBUG: Started inactivity tracking at ${new Date(now).toISOString()}`);
        }
        tracking.consecutive++;
        tracking.readings.push({ timestamp: now, acceleration: accelerationLevel });
        
        // Keep only last 20 readings
        if (tracking.readings.length > 20) {
          tracking.readings = tracking.readings.slice(-20);
        }
      } else {
        // Reset if activity detected
        console.log(`✅ DEBUG: Activity detected (${accelerationLevel}g), resetting inactivity tracking`);
        tracking.startTime = null;
        tracking.consecutive = 0;
        tracking.readings = [];
      }
      
      await this.cacheSet(key, tracking, this.TTL.INACTIVITY_TIMER);
      
      // Return inactivity duration
      const duration = tracking.startTime ? now - tracking.startTime : 0;
      console.log(`⏱️ DEBUG: Inactivity duration: ${duration}ms (${Math.round(duration/1000)}s)`);
      return duration;
    } catch (error) {
      console.error('Error tracking inactivity:', error);
      return 0;
    }
  }

  // Buffer sensor data for trend analysis
  async bufferSensorData(firefighterId, sensorData) {
    try {
      const key = `${this.KEYS.SENSOR_BUFFER}${firefighterId}`;
      const buffer = await this.cacheGet(key) || { readings: [] };
      
      const reading = {
        timestamp: Date.now(),
        heartRate: sensorData.heartRate,
        bodyTemperature: sensorData.bodyTemperature,
        movement: sensorData.movement,
        airQuality: sensorData.airQuality,
        metadata: sensorData.metadata
      };
      
      buffer.readings.push(reading);
      
      // Keep only last 50 readings (approximately 5 minutes of data)
      if (buffer.readings.length > 50) {
        buffer.readings = buffer.readings.slice(-50);
      }
      
      await this.cacheSet(key, buffer, this.TTL.SENSOR_BUFFER);
      
      return buffer.readings;
    } catch (error) {
      console.error('Error buffering sensor data:', error);
      return [];
    }
  }

  // Get sensor data trends
  async getSensorTrends(firefighterId, minutes = 5) {
    try {
      const key = `${this.KEYS.SENSOR_BUFFER}${firefighterId}`;
      const buffer = await this.cacheGet(key);
      
      if (!buffer || !buffer.readings.length) {
        return null;
      }
      
      const cutoffTime = Date.now() - (minutes * 60 * 1000);
      const recentReadings = buffer.readings.filter(r => r.timestamp >= cutoffTime);
      
      if (recentReadings.length === 0) {
        return null;
      }
      
      // Calculate trends
      const hrValues = recentReadings.map(r => r.heartRate).filter(v => v);
      const tempValues = recentReadings.map(r => r.bodyTemperature).filter(v => v);
      
      return {
        heartRate: {
          current: hrValues[hrValues.length - 1],
          min: Math.min(...hrValues),
          max: Math.max(...hrValues),
          avg: hrValues.reduce((a, b) => a + b, 0) / hrValues.length,
          trend: this.calculateTrend(hrValues)
        },
        temperature: {
          current: tempValues[tempValues.length - 1],
          min: Math.min(...tempValues),
          max: Math.max(...tempValues),
          avg: tempValues.reduce((a, b) => a + b, 0) / tempValues.length,
          trend: this.calculateTrend(tempValues),
          deltaFromBaseline: tempValues[tempValues.length - 1] - 37.0
        },
        readingCount: recentReadings.length,
        timespan: minutes
      };
    } catch (error) {
      console.error('Error getting sensor trends:', error);
      return null;
    }
  }

  // Calculate trend direction from values array
  calculateTrend(values) {
    if (values.length < 2) return 'stable';
    
    const firstHalf = values.slice(0, Math.floor(values.length / 2));
    const secondHalf = values.slice(Math.floor(values.length / 2));
    
    const firstAvg = firstHalf.reduce((a, b) => a + b, 0) / firstHalf.length;
    const secondAvg = secondHalf.reduce((a, b) => a + b, 0) / secondHalf.length;
    
    const difference = secondAvg - firstAvg;
    const threshold = firstAvg * 0.05; // 5% change threshold
    
    if (difference > threshold) return 'rising';
    if (difference < -threshold) return 'falling';
    return 'stable';
  }

  // Get alert statistics from cache
  async getAlertStatistics(firefighterId = null, timeframe = '1h') {
    try {
      let keys;
      if (firefighterId) {
        keys = [`${this.KEYS.ALERT_HISTORY}${firefighterId}`];
      } else {
        keys = await this.cacheKeys(`${this.KEYS.ALERT_HISTORY}*`);
      }
      
      const stats = {
        total: 0,
        bySeverity: { critical: 0, high: 0, moderate: 0, low: 0 },
        byType: {},
        timeframe
      };
      
      const cutoffTime = this.getTimeframeCutoff(timeframe);
      
      for (const key of keys) {
        const alerts = await this.cacheGet(key);
        if (alerts && alerts.length) {
          const recentAlerts = alerts.filter(a => a.timestamp >= cutoffTime);
          
          stats.total += recentAlerts.length;
          
          recentAlerts.forEach(alert => {
            stats.bySeverity[alert.severity] = (stats.bySeverity[alert.severity] || 0) + 1;
            stats.byType[alert.type] = (stats.byType[alert.type] || 0) + 1;
          });
        }
      }
      
      return stats;
    } catch (error) {
      console.error('Error getting alert statistics:', error);
      return null;
    }
  }

  // Helper to get cutoff time for timeframe
  getTimeframeCutoff(timeframe) {
    const now = Date.now();
    switch (timeframe) {
      case '15m': return now - (15 * 60 * 1000);
      case '1h': return now - (60 * 60 * 1000);
      case '6h': return now - (6 * 60 * 60 * 1000);
      case '24h': return now - (24 * 60 * 60 * 1000);
      case '7d': return now - (7 * 24 * 60 * 60 * 1000);
      default: return now - (60 * 60 * 1000);
    }
  }

  // Clear cache for specific firefighter
  async clearFirefighterCache(firefighterId) {
    try {
      const keysToDelete = [
        `${this.KEYS.FIREFIGHTER_STATE}${firefighterId}`,
        `${this.KEYS.ALERT_HISTORY}${firefighterId}`,
        `${this.KEYS.HYDRATION_TIMER}${firefighterId}`,
        `${this.KEYS.INACTIVITY_TIMER}${firefighterId}`,
        `${this.KEYS.EQUIPMENT_HISTORY}${firefighterId}`,
        `${this.KEYS.SENSOR_BUFFER}${firefighterId}`
      ];

      // Handle pattern-based keys
      const thresholdKeys = await this.cacheKeys(`${this.KEYS.THRESHOLD_TRACKING}${firefighterId}:*`);
      const cooldownKeys = await this.cacheKeys(`${this.KEYS.ALERT_COOLDOWN}${firefighterId}:*`);
      
      const allKeysToDelete = [...keysToDelete, ...thresholdKeys, ...cooldownKeys];

      for (const key of allKeysToDelete) {
        await this.cacheDel(key);
      }

      console.log(`🧹 Cleared cache for firefighter ${firefighterId} (${allKeysToDelete.length} keys)`);
      return true;
    } catch (error) {
      console.error('Error clearing firefighter cache:', error);
      return false;
    }
  }

  // Health check for cache service
  async healthCheck() {
    try {
      const testKey = 'health:check:' + Date.now();
      const testValue = { timestamp: Date.now(), test: true };
      
      await this.cacheSet(testKey, testValue, 10);
      const retrieved = await this.cacheGet(testKey);
      await this.cacheDel(testKey);
      
      const isWorking = retrieved && retrieved.test === true;
      
      // Count memory entries
      const memoryEntries = this.memoryStore.size;
      const expiredEntries = Array.from(this.memoryTTL.entries())
        .filter(([, expiry]) => expiry && Date.now() >= expiry).length;
      
      // Check Redis status
      const redisStatus = cache.isRedisConnected ? 'connected' : 'disconnected';
      const cacheMode = cache.isRedisConnected ? 'redis' : 'memory-fallback';
      
      return {
        status: isWorking ? 'healthy' : 'degraded',
        cacheMode: cacheMode,
        redis: {
          status: redisStatus,
          connected: cache.isRedisConnected
        },
        memoryStore: {
          entries: memoryEntries,
          expired: expiredEntries,
          active: memoryEntries - expiredEntries
        },
        timestamp: Date.now()
      };
    } catch (error) {
      return {
        status: 'error',
        error: error.message,
        redis: {
          status: 'unknown',
          connected: false
        },
        timestamp: Date.now()
      };
    }
  }

  // Initialize cache service and display status
  async init() {
    if (this.initialized) return;
    
    try {
      const health = await this.healthCheck();
      const mode = health.cacheMode || (cache.isRedisConnected ? 'redis' : 'memory-fallback');
      
      console.log(`
💾 Alert Cache Service Initialized
🔧 Mode: ${mode.toUpperCase()}
📊 Status: ${health.status}
${mode === 'memory-fallback' ? '📝 Using in-memory fallback (Redis unavailable)' : '⚡ Redis connection active'}
      `);
      
      this.initialized = true;
    } catch (error) {
      console.log(`
💾 Alert Cache Service Initialized
🔧 Mode: MEMORY-FALLBACK
📊 Status: degraded
📝 Using in-memory fallback due to cache error
      `);
      this.initialized = true;
    }
  }

  // Get cache statistics
  getCacheStatistics() {
    const now = Date.now();
    let expiredCount = 0;
    let activeCount = 0;
    
    for (const [key, expiry] of this.memoryTTL.entries()) {
      if (expiry && now >= expiry) {
        expiredCount++;
      } else {
        activeCount++;
      }
    }

    return {
      memoryStore: {
        totalEntries: this.memoryStore.size,
        activeEntries: activeCount,
        expiredEntries: expiredCount,
        ttlEntries: this.memoryTTL.size
      },
      keysByPrefix: this.getKeysByPrefix(),
      timestamp: now
    };
  }

  // Get breakdown of keys by prefix
  getKeysByPrefix() {
    const breakdown = {};
    
    for (const key of this.memoryStore.keys()) {
      let prefix = 'unknown';
      
      for (const [prefixName, prefixValue] of Object.entries(this.KEYS)) {
        if (key.startsWith(prefixValue)) {
          prefix = prefixName;
          break;
        }
      }
      
      breakdown[prefix] = (breakdown[prefix] || 0) + 1;
    }
    
    return breakdown;
  }
}

export default new AlertCacheService();
