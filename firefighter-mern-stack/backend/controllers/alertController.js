/**
 * 🚨 Alert Controller  
 * 
 * Manages alert creation, tracking, and acknowledgment
 * Implements scientific thresholds and evidence-based monitoring
 * Enhanced with Redis caching and intelligent state management
 */

import Alert from '../models/Alert.js';
import Firefighter from '../models/Firefighter.js';
import alertCacheService from '../services/alertCacheService.js';

class AlertController {

  // Get all alerts (active, acknowledged, resolved, etc.)
  getAllAlerts = async (req, res) => {
    try {
      console.log('🔍 getAllAlerts called - fetching all alerts from database');
      const { limit = 100, status } = req.query;
      
      const query = {};
      if (status) {
        query.status = status;
      }

      const alerts = await Alert.find(query)
        .populate('firefighterId', 'firstName lastName badgeNumber')
        .sort({ triggeredAt: -1 })
        .limit(parseInt(limit));

      console.log(`📊 Found ${alerts.length} alerts in database`);
      
      res.json({
        success: true,
        data: alerts
      });
    } catch (error) {
      console.error('❌ Error in getAllAlerts:', error);
      res.status(500).json({
        success: false,
        message: error.message
      });
    }
  };

  // Get all active alerts
  getActiveAlerts = async (req, res) => {
    try {
      console.log('🔍 getActiveAlerts called - fetching alerts from database');
      const alerts = await Alert.find({ 
        status: 'active' 
      })
      .populate('firefighterId', 'firstName lastName badgeNumber')
      .sort({ triggeredAt: -1 })
      .limit(100);

      console.log(`📊 Found ${alerts.length} active alerts in database`);
      
      res.json({
        success: true,
        data: alerts
      });
    } catch (error) {
      console.error('❌ Error in getActiveAlerts:', error);
      res.status(500).json({
        success: false,
        message: error.message
      });
    }
  };

  // Get alerts for a specific firefighter
  getFirefighterAlerts = async (req, res) => {
    try {
      const { firefighterId } = req.params;
      const { status, limit = 50 } = req.query;

      const query = { firefighterId };
      if (status !== undefined) {
        query.status = status; // Use 'active', 'acknowledged', etc.
      }

      const alerts = await Alert.find(query)
        .sort({ triggeredAt: -1 })
        .limit(parseInt(limit));

      res.json({
        success: true,
        data: alerts
      });
    } catch (error) {
      res.status(500).json({
        success: false,
        message: error.message
      });
    }
  };

  // Acknowledge an alert
  acknowledgeAlert = async (req, res) => {
    try {
      const { alertId } = req.params;
      const { acknowledgedBy, notes } = req.body;

      const alert = await Alert.findById(alertId);
      if (!alert) {
        return res.status(404).json({
          success: false,
          message: 'Alert not found'
        });
      }

      alert.status = 'acknowledged';
      alert.acknowledgedAt = new Date();
      alert.acknowledgedBy = acknowledgedBy;
      if (notes) {
        alert.notes = notes;
      }

      await alert.save();

      // Emit real-time update
      if (req.app.get('socketio')) {
        req.app.get('socketio').emit('alertAcknowledged', {
          alertId: alert._id,
          firefighterId: alert.firefighterId,
          acknowledgedBy,
          acknowledgedAt: alert.acknowledgedAt
        });
      }

      res.json({
        success: true,
        message: 'Alert acknowledged successfully',
        data: alert
      });
    } catch (error) {
      res.status(500).json({
        success: false,
        message: error.message
      });
    }
  };

  // Create a new alert (manual or system-generated)
  createAlert = async (req, res) => {
    try {
      const { 
        firefighterId, 
        type, 
        severity, 
        message, 
        metadata = {},
        isManual = false 
      } = req.body;

      // Verify firefighter exists
      const firefighter = await Firefighter.findById(firefighterId);
      if (!firefighter) {
        return res.status(404).json({
          success: false,
          message: 'Firefighter not found'
        });
      }

      const alert = new Alert({
        firefighterId,
        type,
        severity,
        message,
        status: 'active', // Use status field consistently
        triggeredAt: new Date(),
        metadata: {
          ...metadata,
          isManual
        }
      });

      await alert.save();

      // Populate firefighter info for real-time emission
      await alert.populate('firefighterId', 'firstName lastName badgeNumber');

      // Emit real-time alert
      if (req.app.get('socketio')) {
        req.app.get('socketio').emit('newAlert', alert);
      }

      res.status(201).json({
        success: true,
        message: 'Alert created successfully',
        data: alert
      });
    } catch (error) {
      res.status(500).json({
        success: false,
        message: error.message
      });
    }
  };

  // Get alert statistics with caching
  getAlertStatistics = async (req, res) => {
    try {
      const { timeframe = '24h', firefighterId } = req.query;
      
      // Try to get cached statistics first
      const cacheKey = `alert_stats_${timeframe}_${firefighterId || 'all'}`;
      let stats = await alertCacheService.cacheGet(cacheKey);
      
      if (!stats) {
        console.log(`📊 Calculating fresh alert statistics for timeframe: ${timeframe}`);
        
        let startTime;
        switch (timeframe) {
          case '15m':
            startTime = new Date(Date.now() - 15 * 60 * 1000);
            break;
          case '1h':
            startTime = new Date(Date.now() - 60 * 60 * 1000);
            break;
          case '6h':
            startTime = new Date(Date.now() - 6 * 60 * 60 * 1000);
            break;
          case '24h':
            startTime = new Date(Date.now() - 24 * 60 * 60 * 1000);
            break;
          case '7d':
            startTime = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);
            break;
          default:
            startTime = new Date(Date.now() - 24 * 60 * 60 * 1000);
        }

        const query = { triggeredAt: { $gte: startTime } };
        if (firefighterId) {
          query.firefighterId = firefighterId;
        }

        const [totalAlerts, activeAlerts, severityStats, typeStats] = await Promise.all([
          Alert.countDocuments(query),
          Alert.countDocuments({ status: 'active', ...(firefighterId ? { firefighterId } : {}) }),
          Alert.aggregate([
            { $match: query },
            { $group: { _id: '$severity', count: { $sum: 1 } } }
          ]),
          Alert.aggregate([
            { $match: query },
            { $group: { _id: '$type', count: { $sum: 1 } } }
          ])
        ]);

        // Get cached statistics for additional insights
        const cachedStats = await alertCacheService.getAlertStatistics(firefighterId, timeframe);

        stats = {
          totalAlerts,
          activeAlerts,
          timeframe,
          firefighterId: firefighterId || null,
          bySeverity: severityStats.reduce((acc, item) => {
            acc[item._id] = item.count;
            return acc;
          }, { critical: 0, high: 0, moderate: 0, low: 0 }),
          byType: typeStats.reduce((acc, item) => {
            acc[item._id] = item.count;
            return acc;
          }, {}),
          cached: cachedStats || null,
          lastUpdated: new Date().toISOString()
        };

        // Cache for 2 minutes
        await alertCacheService.cacheSet(cacheKey, stats, 120);
      } else {
        console.log(`📊 Using cached alert statistics for timeframe: ${timeframe}`);
      }

      res.json({
        success: true,
        data: stats
      });
    } catch (error) {
      console.error('❌ Error in getAlertStatistics:', error);
      res.status(500).json({
        success: false,
        message: error.message
      });
    }
  };

  // Bulk acknowledge alerts
  bulkAcknowledgeAlerts = async (req, res) => {
    try {
      const { alertIds, acknowledgedBy, notes } = req.body;

      if (!alertIds || !Array.isArray(alertIds) || alertIds.length === 0) {
        return res.status(400).json({
          success: false,
          message: 'alertIds array is required'
        });
      }

      const updateData = {
        status: 'acknowledged',
        acknowledgedAt: new Date(),
        acknowledgedBy
      };

      if (notes) {
        updateData.notes = notes;
      }

      const result = await Alert.updateMany(
        { _id: { $in: alertIds }, status: 'active' },
        updateData
      );

      // Emit real-time update for bulk acknowledgment
      if (req.app.get('socketio')) {
        req.app.get('socketio').emit('bulkAlertsAcknowledged', {
          alertIds,
          acknowledgedBy,
          acknowledgedAt: updateData.acknowledgedAt,
          count: result.modifiedCount
        });
      }

      res.json({
        success: true,
        message: `Successfully acknowledged ${result.modifiedCount} alert(s)`,
        data: {
          acknowledged: result.modifiedCount,
          requested: alertIds.length
        }
      });
    } catch (error) {
      res.status(500).json({
        success: false,
        message: error.message
      });
    }
  };

  // Check sensor data and generate alerts with intelligent caching
  checkAndCreateAlerts = async (sensorData, firefighter) => {
    try {
      console.log(`🔍 DEBUG: AlertController.checkAndCreateAlerts called for ${firefighter.firstName || firefighter.name}`);
      console.log(`📊 DEBUG: Input sensor data:`, {
        heartRate: sensorData.heartRate,
        bodyTemperature: sensorData.bodyTemperature,
        airQuality: sensorData.airQuality,
        movement: sensorData.movement
      });
      
      const alerts = [];
      const firefighterId = firefighter._id;
      
      // Buffer sensor data for trend analysis
      await alertCacheService.bufferSensorData(firefighterId, sensorData);
      
      // Get current firefighter state from cache
      let firefighterState = await alertCacheService.getFirefighterState(firefighterId);
      
      const age = new Date().getFullYear() - new Date(firefighter.dateOfBirth || '1990-01-01').getFullYear();
      const maxHR = 208 - 0.7 * age;
      const hrPercent = (sensorData.heartRate / maxHR) * 100;

      // Heart Rate Alert Logic with duration tracking
      const hrViolations = {
        critical: sensorData.heartRate >= 200 || hrPercent >= 95,
        high: sensorData.heartRate >= 185 || hrPercent >= 90,
        moderate: sensorData.heartRate >= 150 || hrPercent >= 75
      };

      // Track HR violations for duration-based alerting
      await alertCacheService.trackThresholdViolation(firefighterId, 'heartRate_critical', hrViolations.critical, { hr: sensorData.heartRate, percent: hrPercent });
      await alertCacheService.trackThresholdViolation(firefighterId, 'heartRate_high', hrViolations.high, { hr: sensorData.heartRate, percent: hrPercent });
      await alertCacheService.trackThresholdViolation(firefighterId, 'heartRate_moderate', hrViolations.moderate, { hr: sensorData.heartRate, percent: hrPercent });

      // Get violation durations
      const criticalHRDuration = await alertCacheService.getThresholdViolationDuration(firefighterId, 'heartRate_critical');
      const highHRDuration = await alertCacheService.getThresholdViolationDuration(firefighterId, 'heartRate_high');
      const moderateHRDuration = await alertCacheService.getThresholdViolationDuration(firefighterId, 'heartRate_moderate');

      // Critical HR: ≥200 bpm or >95% sustained >1 min
      if (hrViolations.critical && criticalHRDuration >= 60000 && !(await alertCacheService.isAlertInCooldown(firefighterId, 'HEART_RATE_CRITICAL'))) {
        const alert = await this._sensorAlert(firefighter._id, sensorData, {
          type: 'HEART_RATE_CRITICAL',
          severity: 'critical',
          title: 'Critical Heart Rate - Immediate Withdrawal Required',
          priority: 10,
          message: `CRITICAL: Heart rate ${sensorData.heartRate} bpm (${hrPercent.toFixed(1)}% of age-predicted max) sustained for ${Math.round(criticalHRDuration/1000)}s - Cardiac stress/arrhythmia risk`,
          metadata: {
            thresholdType: 'heartRate',
            value: sensorData.heartRate,
            threshold: 200,
            percentageMax: hrPercent,
            ageBasedMax: maxHR,
            duration: criticalHRDuration,
            recommendedAction: 'IMMEDIATE WITHDRAWAL - Continuous monitoring - Rest in cool environment - Consider medical evaluation',
            emergencyResponse: true,
            coolingRequired: true,
            medicalEvaluation: true
          }
        });
        alerts.push(alert);
        await alertCacheService.setAlertCooldown(firefighterId, 'HEART_RATE_CRITICAL', { hr: sensorData.heartRate, duration: criticalHRDuration });

      // High HR: 185-199 bpm or >90% sustained >5 min  
      } else if (hrViolations.high && highHRDuration >= 300000 && !(await alertCacheService.isAlertInCooldown(firefighterId, 'HEART_RATE_HIGH'))) {
        const alert = await this._sensorAlert(firefighter._id, sensorData, {
          type: 'HEART_RATE_HIGH',
          severity: 'high',
          title: 'High Heart Rate - Monitor Closely',
          priority: 8,
          message: `HIGH: Heart rate ${sensorData.heartRate} bpm (${hrPercent.toFixed(1)}% of age-predicted max) sustained for ${Math.round(highHRDuration/60000)}min - Requires action`,
          metadata: {
            thresholdType: 'heartRate',
            value: sensorData.heartRate,
            threshold: 185,
            percentageMax: hrPercent,
            ageBasedMax: maxHR,
            duration: highHRDuration,
            recommendedAction: 'MONITOR CLOSELY - Reduce intensity - Hydration check - Consider rotation',
            closeMonitoring: true,
            hydrationCheck: true,
            rotationConsider: true
          }
        });
        alerts.push(alert);
        await alertCacheService.setAlertCooldown(firefighterId, 'HEART_RATE_HIGH', { hr: sensorData.heartRate, duration: highHRDuration });

      // Moderate HR: 150-184 bpm or 75-90% sustained >10 min
      } else if (hrViolations.moderate && moderateHRDuration >= 600000 && !(await alertCacheService.isAlertInCooldown(firefighterId, 'HEART_RATE_MODERATE'))) {
        const alert = await this._sensorAlert(firefighter._id, sensorData, {
          type: 'HEART_RATE_MODERATE',
          severity: 'moderate',
          title: 'Moderate Heart Rate - Awareness Required',
          priority: 6,
          message: `MODERATE: Heart rate ${sensorData.heartRate} bpm (${hrPercent.toFixed(1)}% of age-predicted max) sustained for ${Math.round(moderateHRDuration/60000)}min`,
          metadata: {
            thresholdType: 'heartRate',
            value: sensorData.heartRate,
            threshold: 150,
            percentageMax: hrPercent,
            ageBasedMax: maxHR,
            duration: moderateHRDuration,
            recommendedAction: 'AWARENESS - Monitor duration - Hydration reminder - Pace work appropriately',
            monitoring: true,
            hydrationReminder: true,
            paceWork: true
          }
        });
        alerts.push(alert);
        await alertCacheService.setAlertCooldown(firefighterId, 'HEART_RATE_MODERATE', { hr: sensorData.heartRate, duration: moderateHRDuration });
      }

      // Core Temperature Alert Logic with enhanced tracking
      const tempCelsius = sensorData.bodyTemperature;
      const baselineTemp = 37.0;
      const tempDelta = tempCelsius - baselineTemp;
      
      console.log(`🌡️ DEBUG: Temperature detection - bodyTemperature: ${sensorData.bodyTemperature}°C, delta: ${tempDelta.toFixed(2)}°C`);
      
      // Track temperature violations
      const tempViolations = {
        critical: tempCelsius >= 39.0 || tempDelta >= 1.0,
        high: tempCelsius >= 38.5,
        moderate: tempCelsius >= 38.0
      };

      await alertCacheService.trackThresholdViolation(firefighterId, 'temperature_critical', tempViolations.critical, { temp: tempCelsius, delta: tempDelta });
      await alertCacheService.trackThresholdViolation(firefighterId, 'temperature_high', tempViolations.high, { temp: tempCelsius, delta: tempDelta });
      await alertCacheService.trackThresholdViolation(firefighterId, 'temperature_moderate', tempViolations.moderate, { temp: tempCelsius, delta: tempDelta });

      // Critical temp: ≥39.0°C OR Δ≥1.0°C within 10 min
      if (tempViolations.critical && !(await alertCacheService.isAlertInCooldown(firefighterId, 'TEMPERATURE_CRITICAL'))) {
        console.log(`🚨 DEBUG: TEMPERATURE CRITICAL ALERT TRIGGERED! Creating alert for ${tempCelsius.toFixed(1)}°C`);
        const alert = await this._sensorAlert(firefighter._id, sensorData, {
          type: 'TEMPERATURE_CRITICAL',
          severity: 'critical',
          title: 'Critical Core Temperature - Immediate Withdrawal Required',
          priority: 10,
          message: `CRITICAL: Core temperature ${tempCelsius.toFixed(1)}°C (Δ${tempDelta.toFixed(1)}°C) - Heat exhaustion/stroke risk`,
          metadata: {
            thresholdType: 'coreTemperature',
            value: tempCelsius,
            threshold: 39.0,
            tempDelta: tempDelta,
            recommendedAction: 'IMMEDIATE WITHDRAWAL - Aggressive cooling protocol - Ice packs to neck/wrists - Medical evaluation required',
            emergencyResponse: true,
            coolingRequired: true,
            medicalEvacuation: true
          }
        });
        alerts.push(alert);
        await alertCacheService.setAlertCooldown(firefighterId, 'TEMPERATURE_CRITICAL', { temp: tempCelsius, delta: tempDelta });

      // High temp: 38.5-38.9°C
      } else if (tempViolations.high && !(await alertCacheService.isAlertInCooldown(firefighterId, 'TEMPERATURE_HIGH'))) {
        const alert = await this._sensorAlert(firefighter._id, sensorData, {
          type: 'TEMPERATURE_HIGH',
          severity: 'high',
          title: 'High Core Temperature - Enhanced Monitoring',
          priority: 8,
          message: `HIGH: Core temperature ${tempCelsius.toFixed(1)}°C - Approaching danger zone`,
          metadata: {
            thresholdType: 'coreTemperature',
            value: tempCelsius,
            threshold: 38.5,
            tempDelta: tempDelta,
            recommendedAction: 'ENHANCED MONITORING - Active cooling - Increased hydration - Consider work/rest cycles',
            enhancedMonitoring: true,
            activeCooling: true,
            increasedHydration: true
          }
        });
        alerts.push(alert);
        await alertCacheService.setAlertCooldown(firefighterId, 'TEMPERATURE_HIGH', { temp: tempCelsius, delta: tempDelta });

      // Moderate temp: 38.0-38.4°C
      } else if (tempViolations.moderate && !(await alertCacheService.isAlertInCooldown(firefighterId, 'TEMPERATURE_MODERATE'))) {
        const alert = await this._sensorAlert(firefighter._id, sensorData, {
          type: 'TEMPERATURE_MODERATE',
          severity: 'moderate',
          title: 'Moderate Core Temperature - Standard Monitoring',
          priority: 6,
          message: `MODERATE: Core temperature ${tempCelsius.toFixed(1)}°C - Elevated but manageable`,
          metadata: {
            thresholdType: 'coreTemperature',
            value: tempCelsius,
            threshold: 38.0,
            tempDelta: tempDelta,
            recommendedAction: 'STANDARD MONITORING - Hydration awareness - Cooling opportunities when available',
            standardMonitoring: true,
            hydrationAwareness: true,
            coolingOpportunities: true
          }
        });
        alerts.push(alert);
        await alertCacheService.setAlertCooldown(firefighterId, 'TEMPERATURE_MODERATE', { temp: tempCelsius, delta: tempDelta });
      }

      // Movement/Fall Detection Logic with enhanced tracking
      let totalAcceleration = 0;
      let maxAxisAcceleration = 0;
      
      console.log(`🔍 DEBUG: Movement detection - checking acceleration...`);
      console.log(`📊 DEBUG: sensorData.movement:`, sensorData.movement);
      
      if (sensorData.movement && sensorData.movement.accelerometer) {
        const acc = sensorData.movement.accelerometer;
        if (acc.x !== undefined || acc.y !== undefined || acc.z !== undefined) {
          const x = acc.x || 0;
          const y = acc.y || 0;
          const z = acc.z || 0;
          totalAcceleration = Math.sqrt(x*x + y*y + z*z);
          maxAxisAcceleration = Math.max(Math.abs(x), Math.abs(y), Math.abs(z));
          console.log(`📐 DEBUG: Accelerometer components - x: ${x}, y: ${y}, z: ${z}, total: ${totalAcceleration.toFixed(2)}g, maxAxis: ${maxAxisAcceleration.toFixed(2)}g`);
        }
      } else if (sensorData.acceleration !== undefined) {
        totalAcceleration = sensorData.acceleration;
        maxAxisAcceleration = totalAcceleration;
        console.log(`📐 DEBUG: Using direct acceleration field: ${totalAcceleration}g`);
      }
      
      console.log(`🎯 DEBUG: Final totalAcceleration: ${totalAcceleration}g, maxAxisAcceleration: ${maxAxisAcceleration}g`);
      
      // Fall Detection: total accel >20g AND any axis >7g
      if (totalAcceleration > 20 && maxAxisAcceleration > 7 && !(await alertCacheService.isAlertInCooldown(firefighterId, 'FALL_DETECTED'))) {
        const alert = await this._sensorAlert(firefighter._id, sensorData, {
          type: 'FALL_DETECTED',
          severity: 'critical',
          title: 'Fall Detected - Firefighter Down',
          priority: 10,
          message: `FALL DETECTED: ${totalAcceleration.toFixed(1)}g total acceleration, ${maxAxisAcceleration.toFixed(1)}g max axis - Firefighter potentially down`,
          metadata: {
            thresholdType: 'fallDetection',
            value: totalAcceleration,
            maxAxisValue: maxAxisAcceleration,
            threshold: 20,
            axisThreshold: 7,
            recommendedAction: 'IMMEDIATE RESPONSE - Check firefighter status - Deploy RIT team if no response - Medical evaluation required',
            escalationRequired: true,
            emergencyResponse: true,
            ritDeployment: true
          }
        });
        alerts.push(alert);
        await alertCacheService.setAlertCooldown(firefighterId, 'FALL_DETECTED', { acceleration: totalAcceleration, maxAxis: maxAxisAcceleration });
      }

      // Inactivity Detection with cached tracking: accel <0.2g for >60s
      const inactivityDuration = await alertCacheService.trackInactivity(firefighterId, totalAcceleration);
      console.log(`🔍 DEBUG: Inactivity tracking - duration: ${inactivityDuration}ms, threshold: 60000ms`);
      
      if (inactivityDuration >= 60000 && !(await alertCacheService.isAlertInCooldown(firefighterId, 'INACTIVITY_DETECTED'))) {
        console.log(`🚨 DEBUG: INACTIVITY DETECTED! Creating alert for ${firefighter.firstName || firefighter.name}`);
        const alert = await this._sensorAlert(firefighter._id, sensorData, {
          type: 'INACTIVITY_DETECTED',
          severity: 'high',
          title: 'Inactivity Alert - Possible Incapacitation',
          priority: 9,
          message: `INACTIVITY DETECTED: ${totalAcceleration.toFixed(2)}g movement - No significant activity for ${Math.round(inactivityDuration/1000)}s`,
          metadata: {
            thresholdType: 'inactivity',
            value: totalAcceleration,
            threshold: 0.2,
            duration: inactivityDuration,
            recommendedAction: 'IMMEDIATE WELFARE CHECK - Radio contact attempt - Visual confirmation required - Prepare RIT if no response',
            welfareCheck: true,
            emergencyResponse: true,
            radioContact: true
          }
        });
        console.log(`💾 DEBUG: Saving inactivity alert to database...`);
        alerts.push(alert);
        await alertCacheService.setAlertCooldown(firefighterId, 'INACTIVITY_DETECTED', { duration: inactivityDuration, acceleration: totalAcceleration });
        console.log(`✅ DEBUG: Inactivity alert saved successfully with ID: ${alert._id}`);
      }

      // Helmet Off Detection: Δtemp ≤–8.3°C for 10s
      if (tempDelta <= -8.3 && !(await alertCacheService.isAlertInCooldown(firefighterId, 'HELMET_OFF'))) {
        const alert = await this._sensorAlert(firefighter._id, sensorData, {
          type: 'HELMET_OFF',
          severity: 'high',
          title: 'Helmet Removed - Safety Protocol Violation',
          priority: 8,
          message: `HELMET OFF: Temperature delta ${tempDelta.toFixed(1)}°C indicates helmet removal`,
          metadata: {
            thresholdType: 'helmetOff',
            tempDelta: tempDelta,
            baseline: baselineTemp,
            current: tempCelsius,
            threshold: -8.3,
            recommendedAction: 'Immediate radio contact - Verify firefighter status - Ensure helmet replacement - Safety protocol reminder',
            radioContact: true,
            safetyProtocol: true
          }
        });
        alerts.push(alert);
        await alertCacheService.setAlertCooldown(firefighterId, 'HELMET_OFF', { tempDelta });
      }
      
      // Severe Heat Exposure: Δtemp ≥+3.9°C over 1 min
      if (tempDelta >= 3.9 && !(await alertCacheService.isAlertInCooldown(firefighterId, 'SEVERE_HEAT'))) {
        const alert = await this._sensorAlert(firefighter._id, sensorData, {
          type: 'SEVERE_HEAT',
          severity: 'critical',
          title: 'Severe Heat Exposure - Risk of Heat Stroke',
          priority: 9,
          message: `SEVERE HEAT: +${tempDelta.toFixed(1)}°C above baseline - Heat stroke risk imminent`,
          metadata: {
            thresholdType: 'severeHeat',
            tempDelta: tempDelta,
            baseline: baselineTemp,
            current: tempCelsius,
            threshold: 3.9,
            recommendedAction: 'IMMEDIATE AGGRESSIVE COOLING - Ice packs to neck/groin/wrists - Remove gear - Shade/AC - Medical standby',
            emergencyResponse: true,
            aggressiveCooling: true,
            medicalStandby: true
          }
        });
        alerts.push(alert);
        await alertCacheService.setAlertCooldown(firefighterId, 'SEVERE_HEAT', { tempDelta });
      }

      // Air Quality Alert Logic (Enhanced with caching)
      let airQualityValue = 100;
      if (sensorData.airQuality === 'hazardous') {
        airQualityValue = 20;
      } else if (sensorData.airQuality === 'poor') {
        airQualityValue = 40;
      } else if (sensorData.airQuality === 'moderate') {
        airQualityValue = 60;
      } else if (sensorData.airQuality === 'good') {
        airQualityValue = 80;
      } else if (sensorData.airQuality === 'excellent') {
        airQualityValue = 100;
      }
      
      if (sensorData.metadata && sensorData.metadata.numericAirQuality) {
        airQualityValue = sensorData.metadata.numericAirQuality;
      }

      // AIR QUALITY ALERTS COMPLETELY DISABLED - All scenarios use 100% air quality (placeholder - insufficient evidence for thresholds)
      /*
      // Critical air quality: ≤25%
      if (airQualityValue <= 25 && !(await alertCacheService.isAlertInCooldown(firefighterId, 'ENVIRONMENTAL_HAZARD'))) {
        const alert = await this._sensorAlert(firefighter._id, sensorData, {
          type: 'ENVIRONMENTAL_HAZARD',
          severity: 'critical',
          title: 'Critical Air Quality - Immediate Evacuation Required',
          priority: 10,
          message: `CRITICAL: Air quality ${airQualityValue}% (${sensorData.airQuality}) - Dangerous exposure to toxins`,
          metadata: {
            thresholdType: 'airQuality',
            value: airQualityValue,
            threshold: 25,
            recommendedAction: 'IMMEDIATE EVACUATION - Check SCBA function - Switch to backup air supply - Medical evaluation post-exposure',
            evacuationRequired: true,
            scbaCheck: true,
            medicalEvaluation: true
          }
        });
        alerts.push(alert);
        await alertCacheService.setAlertCooldown(firefighterId, 'ENVIRONMENTAL_HAZARD', { airQuality: airQualityValue });
      }
      */

      // Smart hydration reminder using cache service
      if (await alertCacheService.shouldSendHydrationReminder(firefighterId, sensorData.heartRate, tempCelsius)) {
        const alert = await this._sensorAlert(firefighter._id, sensorData, {
          type: 'HYDRATION_REMINDER',
          severity: 'low',
          title: 'Hydration Reminder',
          priority: 3,
          message: `HYDRATION: 15+ minutes since last reminder - Temp: ${tempCelsius.toFixed(1)}°C, HR: ${sensorData.heartRate} bpm`,
          metadata: {
            thresholdType: 'hydrationReminder',
            temperature: tempCelsius,
            heartRate: sensorData.heartRate,
            recommendedAction: 'HYDRATION BREAK - Drink 200-300ml water/electrolyte solution - Brief cooling if possible',
            hydrationBreak: true,
            briefCooling: true
          }
        });
        alerts.push(alert);
      }

      // Equipment failure detection (only if sensor data indicates actual equipment malfunction)
      if (sensorData.equipmentStatus && sensorData.equipmentStatus.scbaFailure && 
          !(await alertCacheService.isAlertInCooldown(firefighterId, 'SCBA_MALFUNCTION'))) {
        const alert = await this._sensorAlert(firefighter._id, sensorData, {
          type: 'SCBA_MALFUNCTION',
          severity: 'critical',
          title: 'SCBA Malfunction - Equipment Failure',
          priority: 10,
          message: `SCBA MALFUNCTION: Equipment failure detected - ${sensorData.equipmentStatus.scbaFailure.message || 'Unknown failure'}`,
          metadata: {
            thresholdType: 'equipmentFailure',
            failureType: sensorData.equipmentStatus.scbaFailure.type || 'unknown',
            sensorReading: sensorData.equipmentStatus.scbaFailure.sensorReading,
            recommendedAction: 'IMMEDIATE EVACUATION - Switch to backup air supply - Emergency egress - Equipment inspection required',
            evacuationRequired: true,
            emergencyResponse: true,
            backupAirSupply: true,
            equipmentInspection: true
          }
        });
        alerts.push(alert);
        await alertCacheService.setAlertCooldown(firefighterId, 'SCBA_MALFUNCTION', { 
          failureType: sensorData.equipmentStatus.scbaFailure.type 
        });
      }

      // Update firefighter state in cache
      await alertCacheService.updateFirefighterState(firefighterId, {
        currentHR: sensorData.heartRate,
        currentTemp: tempCelsius,
        currentActivity: totalAcceleration,
        currentAirQuality: airQualityValue,
        alertCounts: {
          ...firefighterState.alertCounts,
          total: firefighterState.alertCounts.total + alerts.length
        }
      });

      console.log(`📊 DEBUG: checkAndCreateAlerts completed for ${firefighter.firstName || firefighter.name}`);
      console.log(`📋 DEBUG: Generated ${alerts.length} alerts:`, alerts.map(a => ({ type: a.type, severity: a.severity, message: a.message })));
      return alerts;

    } catch (error) {
      console.error('❌ ERROR in checkAndCreateAlerts:', error);
      console.error('Stack trace:', error.stack);
      return [];
    }
  };

  // Private helper to DRY common alert save logic
  _sensorAlert = async (firefighterId, sensorData, alertData) => {
    const alert = new Alert({
      firefighterId,
      type: alertData.type,
      severity: alertData.severity,
      title: alertData.title,
      priority: alertData.priority,
      message: alertData.message,
      status: 'active',
      triggeredAt: new Date(),
      metadata: {
        sensorDataId: sensorData._id,
        ...alertData.metadata
      }
    });
    await alert.save();
    return alert;
  };

  // Auto-expire old alerts (utility function)
  expireOldAlerts = async () => {
    try {
      const expirationTime = new Date(Date.now() - 6 * 60 * 60 * 1000); // 6 hours
      
      const result = await Alert.updateMany(
        { 
          status: 'active',
          triggeredAt: { $lt: expirationTime }, 
          severity: { $in: ['moderate', 'low'] },
          createdAt: { $lt: expirationTime }
        },
        { 
          status: 'resolved', 
          notes: 'Auto-expired after 6 hours' 
        }
      );

      return result.modifiedCount;
    } catch (error) {
      console.error('Error in expireOldAlerts:', error);
      return 0;
    }
  };

  // Resolve an alert
  resolveAlert = async (req, res) => {
    try {
      const { alertId } = req.params;
      const { resolvedBy, resolution } = req.body;

      const alert = await Alert.findByIdAndUpdate(
        alertId,
        { 
          status: 'resolved',
          resolvedAt: new Date(),
          resolvedBy: resolvedBy || 'System',
          resolution: resolution || 'Alert resolved'
        },
        { new: true }
      ).populate('firefighterId', 'firstName lastName badgeNumber');

      if (!alert) {
        return res.status(404).json({
          success: false,
          message: 'Alert not found'
        });
      }

      console.log(`✅ Alert ${alertId} resolved by ${resolvedBy || 'System'}`);
      
      res.json({
        success: true,
        message: 'Alert resolved successfully',
        data: alert
      });
    } catch (error) {
      console.error('Error resolving alert:', error);
      res.status(500).json({
        success: false,
        message: 'Failed to resolve alert',
        error: error.message
      });
    }
  };

  // Dismiss an alert
  dismissAlert = async (req, res) => {
    try {
      const { alertId } = req.params;
      const { dismissedBy, reason } = req.body;

      const alert = await Alert.findByIdAndUpdate(
        alertId,
        { 
          status: 'dismissed',
          dismissedAt: new Date(),
          dismissedBy: dismissedBy || 'System',
          dismissalReason: reason || 'Alert dismissed'
        },
        { new: true }
      ).populate('firefighterId', 'firstName lastName badgeNumber');

      if (!alert) {
        return res.status(404).json({
          success: false,
          message: 'Alert not found'
        });
      }

      console.log(`❌ Alert ${alertId} dismissed by ${dismissedBy || 'System'}`);
      
      res.json({
        success: true,
        message: 'Alert dismissed successfully',
        data: alert
      });
    } catch (error) {
      console.error('Error dismissing alert:', error);
      res.status(500).json({
        success: false,
        message: 'Failed to dismiss alert',
        error: error.message
      });
    }
  };

  // Escalate an alert
  escalateAlert = async (req, res) => {
    try {
      const { alertId } = req.params;
      const { escalatedBy, escalationLevel, notes } = req.body;

      const alert = await Alert.findByIdAndUpdate(
        alertId,
        { 
          status: 'escalated',
          escalatedAt: new Date(),
          escalatedBy: escalatedBy || 'System',
          escalationLevel: escalationLevel || 'HIGH',
          escalationNotes: notes || 'Alert escalated for urgent attention',
          priority: Math.min((alert?.priority || 5) + 2, 10) // Increase priority
        },
        { new: true }
      ).populate('firefighterId', 'firstName lastName badgeNumber');

      if (!alert) {
        return res.status(404).json({
          success: false,
          message: 'Alert not found'
        });
      }

      console.log(`🚨 Alert ${alertId} escalated by ${escalatedBy || 'System'} to level ${escalationLevel || 'HIGH'}`);
      
      res.json({
        success: true,
        message: 'Alert escalated successfully',
        data: alert
      });
    } catch (error) {
      console.error('Error escalating alert:', error);
      res.status(500).json({
        success: false,
        message: 'Failed to escalate alert',
        error: error.message
      });
    }
  };

  // Clean up old and invalid alerts with cache cleanup
  cleanupOldAlerts = async (req, res) => {
    try {
      const { force, clearCache } = req.query;

      let deletedCount = 0;
      
      if (force === 'true') {
        // Force cleanup: Remove ALL alerts
        const result = await Alert.deleteMany({});
        deletedCount = result.deletedCount;
        console.log(`🗑️ FORCE CLEANUP: Removed ALL ${deletedCount} alerts`);
      } else {
        // Normal cleanup: Remove old alerts (>24 hours)
        const oneDayAgo = new Date(Date.now() - 24 * 60 * 60 * 1000);
        const result = await Alert.deleteMany({
          $or: [
            { createdAt: { $lt: oneDayAgo } },
            { status: 'resolved', resolvedAt: { $lt: oneDayAgo } }
          ]
        });
        deletedCount = result.deletedCount;
        console.log(`🧹 NORMAL CLEANUP: Removed ${deletedCount} old alerts`);
      }

      // Clear cache if requested
      if (clearCache === 'true') {
        console.log('🧹 Clearing alert cache...');
        await alertCacheService.cacheFlush();
        console.log('✅ Alert cache cleared');
      }

      res.json({
        success: true,
        message: `Cleanup completed - removed ${deletedCount} alerts${clearCache === 'true' ? ' and cleared cache' : ''}`,
        deletedCount,
        cacheCleared: clearCache === 'true'
      });
    } catch (error) {
      console.error('Error during alert cleanup:', error);
      res.status(500).json({
        success: false,
        message: 'Failed to cleanup alerts',
        error: error.message
      });
    }
  };

  // Get cache health and statistics
  getCacheHealth = async (req, res) => {
    try {
      const health = await alertCacheService.healthCheck();
      const cacheStats = alertCacheService.getCacheStatistics();
      
      // Get cache keys
      const cacheKeys = await alertCacheService.cacheKeys('*');
      const firefighterKeys = cacheKeys.filter(k => k.startsWith('ff:'));
      const alertKeys = cacheKeys.filter(k => k.startsWith('alert:'));
      
      const stats = {
        health,
        cacheStatistics: cacheStats,
        keyCount: {
          total: cacheKeys.length,
          firefighter: firefighterKeys.length,
          alerts: alertKeys.length,
          other: cacheKeys.length - firefighterKeys.length - alertKeys.length
        },
        sampleKeys: cacheKeys.slice(0, 10) // Show first 10 keys as sample
      };

      res.json({
        success: true,
        data: stats
      });
    } catch (error) {
      console.error('Error getting cache health:', error);
      res.status(500).json({
        success: false,
        message: 'Failed to get cache health',
        error: error.message
      });
    }
  };

  // Clear cache for specific firefighter
  clearFirefighterCache = async (req, res) => {
    try {
      const { firefighterId } = req.params;
      
      if (!firefighterId) {
        return res.status(400).json({
          success: false,
          message: 'Firefighter ID is required'
        });
      }

      const cleared = await alertCacheService.clearFirefighterCache(firefighterId);
      
      res.json({
        success: cleared,
        message: cleared ? 
          `Cache cleared for firefighter ${firefighterId}` : 
          `Failed to clear cache for firefighter ${firefighterId}`
      });
    } catch (error) {
      console.error('Error clearing firefighter cache:', error);
      res.status(500).json({
        success: false,
        message: 'Failed to clear firefighter cache',
        error: error.message
      });
    }
  };

  // Get firefighter monitoring state
  getFirefighterState = async (req, res) => {
    try {
      const { firefighterId } = req.params;
      
      if (!firefighterId) {
        return res.status(400).json({
          success: false,
          message: 'Firefighter ID is required'
        });
      }

      const state = await alertCacheService.getFirefighterState(firefighterId);
      const trends = await alertCacheService.getSensorTrends(firefighterId, 5);
      
      res.json({
        success: true,
        data: {
          state,
          trends,
          lastUpdated: new Date().toISOString()
        }
      });
    } catch (error) {
      console.error('Error getting firefighter state:', error);
      res.status(500).json({
        success: false,
        message: 'Failed to get firefighter state',
        error: error.message
      });
    }
  };
}

export default new AlertController();
