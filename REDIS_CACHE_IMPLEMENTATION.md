# 🚨 Redis Cache Implementation with In-Memory Fallback

## Overview
Enhanced the FireWatch firefighter monitoring system with intelligent Redis caching and in-memory fallback to optimize alert processing, state tracking, and threshold monitoring.

## Key Components

### 1. Alert Cache Service (`services/alertCacheService.js`)
- **Intelligent State Management**: Tracks firefighter vitals, alert history, and threshold violations
- **Redis + Memory Fallback**: Automatically switches to in-memory cache if Redis is unavailable
- **Smart Cooldown System**: Prevents alert spam with configurable cooldown periods per alert type
- **Duration-Based Threshold Tracking**: Monitors sustained threshold violations for time-sensitive alerts
- **Sensor Data Buffering**: Maintains rolling buffer of sensor readings for trend analysis

#### Key Features:
- Firefighter state caching (5-minute TTL)
- Alert cooldown management (1-5 minutes based on severity)
- Threshold violation duration tracking (30 minutes TTL)
- Hydration reminder timing (15-minute intervals)
- Inactivity detection with persistence
- Equipment failure history tracking
- Sensor data trend analysis

### 2. Enhanced Alert Controller (`controllers/alertController.js`)
- **Cache-Aware Alert Processing**: Uses cache service for intelligent alert generation
- **Duration-Based Alerts**: Implements proper threshold monitoring with time requirements:
  - **Heart Rate**: 150-184 bpm (10 min), 185-199 bpm (5 min), ≥200 bpm (1 min)
  - **Temperature**: 38.0-38.4°C, 38.5-38.9°C, ≥39.0°C
  - **Movement**: Fall detection (>20g + >7g axis), Inactivity (<0.2g for >60s)
  - **Air Quality**: Critical ≤25%, High ≤50%
- **Smart Hydration Reminders**: Every 15 minutes when HR≥150 or temp≥38.0°C
- **Equipment Failure Tracking**: Historical failure analysis with environmental correlation

#### New Endpoints:
- `GET /alerts/cache/health` - Cache health status
- `GET /alerts/firefighter/:id/state` - Real-time firefighter state
- `DELETE /alerts/firefighter/:id/cache` - Clear firefighter cache

### 3. Enhanced Simulation Controller (`controllers/simulationController.js`)
- **Cache Integration**: Updates firefighter state during simulation
- **Realistic Threshold Testing**: Scenarios designed to trigger specific alert types
- **Enhanced Debugging**: Detailed logging for threshold verification
- **Real-time State Updates**: Maintains cache consistency during simulations

#### New Endpoint:
- `GET /simulation/statistics` - Simulation stats with cache data

## Alert Thresholds Implementation

### Heart Rate Alerts
```javascript
// Critical: ≥200 bpm OR >95% age-predicted max sustained >1 min
if (hrViolations.critical && criticalHRDuration >= 60000 && !(await alertCacheService.isAlertInCooldown(firefighterId, 'HEART_RATE_CRITICAL')))

// High: 185-199 bpm OR >90% age-predicted max sustained >5 min  
if (hrViolations.high && highHRDuration >= 300000 && !(await alertCacheService.isAlertInCooldown(firefighterId, 'HEART_RATE_HIGH')))

// Moderate: 150-184 bpm OR 75-90% age-predicted max sustained >10 min
if (hrViolations.moderate && moderateHRDuration >= 600000 && !(await alertCacheService.isAlertInCooldown(firefighterId, 'HEART_RATE_MODERATE')))
```

### Core Temperature Alerts
```javascript
// Critical: ≥39.0°C OR Δ≥1.0°C within 10 min
if (tempCelsius >= 39.0 || tempDelta >= 1.0)

// High: 38.5-38.9°C
if (tempCelsius >= 38.5)

// Moderate: 38.0-38.4°C
if (tempCelsius >= 38.0)
```

### Movement Alerts
```javascript
// Fall Detection: total accel >20g AND any axis >7g
if (totalAcceleration > 20 && maxAxisAcceleration > 7)

// Inactivity Detection: accel <0.2g for >60s
if (inactivityDuration >= 60000)
```

## Cache Key Structure

### Prefixes
- `ff:state:` - Firefighter current state
- `ff:alerts:` - Alert history per firefighter
- `ff:thresholds:` - Threshold violation tracking
- `ff:hydration:` - Hydration reminder timing
- `ff:inactivity:` - Inactivity duration tracking
- `ff:equipment:` - Equipment failure history
- `ff:sensors:` - Sensor data buffer
- `alert:cooldown:` - Alert cooldown management

### TTL Values
- Firefighter State: 5 minutes
- Alert History: 1 hour
- Threshold Tracking: 30 minutes
- Hydration Timer: 15 minutes
- Inactivity Timer: 3 minutes
- Equipment History: 2 hours
- Sensor Buffer: 10 minutes
- Alert Cooldown: 1-5 minutes (varies by alert type)

## Benefits

### Performance
- **Reduced Database Load**: Cache frequently accessed data
- **Faster Alert Processing**: In-memory threshold checking
- **Real-time Responsiveness**: Immediate cache access for critical operations

### Reliability
- **Automatic Fallback**: Seamless transition to in-memory cache if Redis fails
- **State Persistence**: Maintains firefighter state across server restarts (when Redis available)
- **Robust Error Handling**: Graceful degradation without service interruption

### Intelligence
- **Smart Cooldowns**: Prevents alert fatigue while maintaining safety
- **Duration Tracking**: Accurate time-based threshold monitoring
- **Trend Analysis**: Historical data for predictive insights
- **Equipment Correlation**: Links environmental conditions to equipment failures

## Configuration

### Environment Variables
```bash
REDIS_URL=redis://localhost:6379
REDIS_PASSWORD=your_password
REDIS_DB=0
DISABLE_REDIS=false  # Set to 'true' to force memory-only mode
```

### Cooldown Periods (configurable in alertCacheService.js)
```javascript
COOLDOWNS = {
  HEART_RATE_MODERATE: 5 * 60 * 1000,    // 5 minutes
  HEART_RATE_HIGH: 3 * 60 * 1000,        // 3 minutes
  HEART_RATE_CRITICAL: 1 * 60 * 1000,    // 1 minute
  TEMPERATURE_CRITICAL: 1 * 60 * 1000,   // 1 minute
  FALL_DETECTED: 30 * 1000,              // 30 seconds
  INACTIVITY_DETECTED: 2 * 60 * 1000,    // 2 minutes
  HYDRATION_REMINDER: 15 * 60 * 1000,    // 15 minutes
  // ... other alert types
}
```

## Testing

### Cache Integration Test
Run `node tests/cacheIntegrationTest.js` to verify:
- Redis connection and fallback
- Cache operations (set/get/delete)
- Alert cache service functionality
- Threshold tracking
- Cooldown management
- Sensor data buffering

### API Testing
- Test alert endpoints for cache integration
- Verify real-time updates with cached state
- Confirm threshold duration enforcement
- Validate cooldown behavior

## Monitoring

### Health Checks
- **Cache Health**: `GET /alerts/cache/health`
- **Firefighter State**: `GET /alerts/firefighter/:id/state`
- **Simulation Stats**: `GET /simulation/statistics`

### Logging
- Redis connection status
- Cache hit/miss ratios
- Threshold violation tracking
- Alert generation with cache context
- Automatic fallback events

This implementation provides a robust, scalable foundation for real-time firefighter monitoring with intelligent alert management and state persistence.
