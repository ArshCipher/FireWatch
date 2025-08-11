/**
 * 📊 Simulation Controller
 * 
 * Handles data simulation scenarios for testing and training
 * Enhanced with Redis caching and intelligent state management
 */

import Firefighter from '../models/Firefighter.js';
import SensorData from '../models/SensorData.js';
import Alert from '../models/Alert.js';
import AlertController from './alertController.js';
import alertCacheService from '../services/alertCacheService.js';

class SimulationController {
  constructor() {
    this.activeSimulations = new Map();
    this.simulationIntervals = new Map();
    
    // Initialize scenarios with sustained-duration thresholds and zero environmental noise
    this.scenarios = {
      'routine_training': {
        id: 'routine_training',
        name: '🔥 Routine Training Exercise',
        description: 'TRAINING: Moderate heart rate (150–184 bpm) + High temperature (38.5–38.9 °C)',
        duration: 45,
        heartRateProfile: {
          baseline: 70,
          peak: 170,
          variability: 10,
          spikeProbability: 0.02,
          sustainedElevation: 0.1,
          criticalDurationMs: 60000,
          highDurationMs: 300000,
          moderateDurationMs: 600000
        },
        temperatureProfile: {
          baseline: 37.0,
          peak: 38.7,
          riseRate: 0.15,
          deltaThreshold: 0.9,
          criticalDurationMs: 60000,
          highDurationMs: 300000,
          moderateDurationMs: 600000
        },
        movementProfile: { activityLevel: 'MODERATE', fallRisk: 0, inactivityPeriods: false, baseAcceleration: { x:2, y:1.8, z:2.2 } },
        environmentalFactors: { ambientTemp: 0, humidity: 0, airQuality: 100 }
      },

      'heat_exhaustion': {
        id: 'heat_exhaustion',
        name: '🌡️ Heat Exhaustion Emergency',
        description: 'HEAT EXHAUSTION: Critical temperature (≥39 °C) + High heart rate (185–199 bpm)',
        duration: 30,
        heartRateProfile: {
          baseline: 95,
          peak: 195,
          variability: 10,
          spikeProbability: 0.18,
          sustainedElevation: 0.8,
          criticalDurationMs: 60000,
          highDurationMs: 300000,
          moderateDurationMs: 600000
        },
        temperatureProfile: {
          baseline: 38.0,
          peak: 39.2,
          riseRate: 0.50,
          deltaThreshold: 1.2,
          criticalDurationMs: 60000,
          highDurationMs: 300000,
          moderateDurationMs: 600000
        },
        movementProfile: { activityLevel: 'MODERATE', fallRisk: 0, inactivityPeriods: false, baseAcceleration: { x:2.5, y:2.0, z:2.8 } },
        environmentalFactors: { ambientTemp: 0, humidity: 0, airQuality: 100 }
      },

      'fall_incident': {
        id: 'fall_incident',
        name: '⚠️ Fall Incident Response',
        description: 'FALL INCIDENT: Fall detection (>20 g + >7 g axis) + Inactivity (<0.2 g)',
        duration: 30,
        heartRateProfile: {
          baseline: 85,
          peak: 140,
          variability: 15,
          spikeProbability: 0.08,
          sustainedElevation: 0.3,
          criticalDurationMs: 60000,
          highDurationMs: 300000,
          moderateDurationMs: 600000
        },
        temperatureProfile: {
          baseline: 37.1,
          peak: 37.4,
          riseRate: 0.05,
          deltaThreshold: 0.3,
          criticalDurationMs: 60000,
          highDurationMs: 300000,
          moderateDurationMs: 600000
        },
        movementProfile: { activityLevel: 'HIGH', fallRisk: 0.35, inactivityPeriods: true, baseAcceleration: { x:25.0, y:20.0, z:22.0 } },
        environmentalFactors: { ambientTemp: 0, humidity: 0, airQuality: 100 }
      },

      'inactivity_scenario': {
        id: 'inactivity_scenario',
        name: '😴 Firefighter Incapacitation Scenario',
        description: 'INACTIVITY: Movement <0.2 g → sustained inactivity alert',
        duration: 15,
        heartRateProfile: {
          baseline: 85,
          peak: 120,
          variability: 10,
          spikeProbability: 0.01,
          sustainedElevation: 0.05,
          criticalDurationMs: 60000,
          highDurationMs: 300000,
          moderateDurationMs: 600000
        },
        temperatureProfile: {
          baseline: 37.0,
          peak: 37.2,
          riseRate: 0.02,
          deltaThreshold: 0.2,
          criticalDurationMs: 60000,
          highDurationMs: 300000,
          moderateDurationMs: 600000
        },
        movementProfile: { activityLevel: 'LOW', fallRisk: 0.02, inactivityPeriods: true, baseAcceleration: { x:0.06, y:0.05, z:0.05 } },
        environmentalFactors: { ambientTemp: 0, humidity: 0, airQuality: 100 }
      },

      'wildfire_suppression': {
        id: 'wildfire_suppression',
        name: '🔥 Wildfire Suppression',
        description: 'WILDFIRE: Critical temperature (≥39 °C) + Moderate HR (150-184 bpm)',
        duration: 120,
        heartRateProfile: {
          baseline: 85,
          peak: 165,
          variability: 15,
          spikeProbability: 0.05,
          sustainedElevation: 0.2,
          criticalDurationMs: 60000,
          highDurationMs: 300000,
          moderateDurationMs: 600000
        },
        temperatureProfile: {
          baseline: 39.1,
          peak: 39.5,
          riseRate: 0.40,
          deltaThreshold: 1.7,
          criticalDurationMs: 60000,
          highDurationMs: 300000,
          moderateDurationMs: 600000
        },
        movementProfile: { activityLevel: 'MODERATE', fallRisk: 0, inactivityPeriods: false, baseAcceleration: { x:3.0, y:2.5, z:3.2 } },
        environmentalFactors: { ambientTemp: 0, humidity: 0, airQuality: 100 }
      },

      'search_rescue': {
        id: 'search_rescue',
        name: '🔍 Search & Rescue Operations',
        description: 'SEARCH & RESCUE: Moderate temp (38.0–38.4 °C) + HR (150–184 bpm)',
        duration: 75,
        heartRateProfile: {
          baseline: 80,
          peak: 165,
          variability: 15,
          spikeProbability: 0.08,
          sustainedElevation: 0.5,
          criticalDurationMs: 60000,
          highDurationMs: 300000,
          moderateDurationMs: 600000
        },
        temperatureProfile: {
          baseline: 37.2,
          peak: 37.9,
          riseRate: 0.15,
          deltaThreshold: 0.8,
          criticalDurationMs: 60000,
          highDurationMs: 300000,
          moderateDurationMs: 600000
        },
        movementProfile: { activityLevel: 'MODERATE', fallRisk: 0, inactivityPeriods: false, baseAcceleration: { x:3.0, y:2.5, z:3.2 } },
        environmentalFactors: { ambientTemp: 0, humidity: 0, airQuality: 100 }
      },

      'hazmat_response': {
        id: 'hazmat_response',
        name: '☢️ HAZMAT Response',
        description: 'HAZMAT: Critical air quality (≤25 %)',
        duration: 45,
        heartRateProfile: {
          baseline: 85,
          peak: 125,
          variability: 15,
          spikeProbability: 0.05,
          sustainedElevation: 0.2,
          criticalDurationMs: 60000,
          highDurationMs: 300000,
          moderateDurationMs: 600000
        },
        temperatureProfile: {
          baseline: 37.1,
          peak: 37.4,
          riseRate: 0.05,
          deltaThreshold: 0.3,
          criticalDurationMs: 60000,
          highDurationMs: 300000,
          moderateDurationMs: 600000
        },
        movementProfile: { activityLevel: 'MODERATE', fallRisk: 0, inactivityPeriods: false, baseAcceleration: { x:2.8, y:2.2, z:3.0 } },
        environmentalFactors: { ambientTemp: 0, humidity: 0, airQuality: 100 }
      },

      'equipment_failure_scenario': {
        id: 'equipment_failure_scenario',
        name: '🛡️ Equipment Failure Emergency',
        description: 'EQUIPMENT: SCBA and other gear failures',
        duration: 25,
        heartRateProfile: {
          baseline: 85,
          peak: 140,
          variability: 20,
          spikeProbability: 0.10,
          sustainedElevation: 0.4,
          criticalDurationMs: 60000,
          highDurationMs: 300000,
          moderateDurationMs: 600000
        },
        temperatureProfile: {
          baseline: 37.0,
          peak: 37.2,
          riseRate: 0.05,
          deltaThreshold: 0.2,
          criticalDurationMs: 60000,
          highDurationMs: 300000,
          moderateDurationMs: 600000
        },
        movementProfile: { activityLevel: 'MODERATE', fallRisk: 0, inactivityPeriods: false, baseAcceleration: { x:3.0, y:2.5, z:3.2 } },
        environmentalFactors: { ambientTemp: 0, humidity: 0, airQuality: 100 }
      },

      'medical_emergency_scenario': {
        id: 'medical_emergency_scenario',
        name: '🚑 Medical Emergency Simulation',
        description: 'MEDICAL EMERGENCY: Critical HR (≥200 bpm)',
        duration: 20,
        heartRateProfile: {
          baseline: 170,
          peak: 220,
          variability: 15,
          spikeProbability: 0.40,
          sustainedElevation: 0.9,
          criticalDurationMs: 60000,
          highDurationMs: 300000,
          moderateDurationMs: 600000
        },
        temperatureProfile: {
          baseline: 37.0,
          peak: 37.2,
          riseRate: 0.02,
          deltaThreshold: 0.2,
          criticalDurationMs: 60000,
          highDurationMs: 300000,
          moderateDurationMs: 600000
        },
        movementProfile: { activityLevel: 'LOW', fallRisk: 0, inactivityPeriods: false, baseAcceleration: { x:1.0, y:0.8, z:1.2 } },
        environmentalFactors: { ambientTemp: 0, humidity: 0, airQuality: 100 }
      },

      'immobility_scenario': {
        id: 'immobility_scenario',
        name: '🚫 Extended Immobility Crisis',
        description: 'IMMOBILITY: Inactivity (<0.2 g)',
        duration: 10,
        heartRateProfile: {
          baseline: 85,
          peak: 135,
          variability: 10,
          spikeProbability: 0.01,
          sustainedElevation: 0.1,
          criticalDurationMs: 60000,
          highDurationMs: 300000,
          moderateDurationMs: 600000
        },
        temperatureProfile: {
          baseline: 36.9,
          peak: 37.4,
          riseRate: 0.05,
          deltaThreshold: 0.5,
          criticalDurationMs: 60000,
          highDurationMs: 300000,
          moderateDurationMs: 600000
        },
        movementProfile: { activityLevel: 'LOW', fallRisk: 0.05, inactivityPeriods: true, baseAcceleration: { x:0.06, y:0.04, z:0.05 } },
        environmentalFactors: { ambientTemp: 0, humidity: 0, airQuality: 100 }
      },

      'communication_lost_scenario': {
        id: 'communication_lost_scenario',
        name: '📡 Communication Breakdown',
        description: 'RADIO LOSS: No sensor data → COMMUNICATION_LOST alert only',
        duration: 35,
        communicationFailure: true,
        heartRateProfile: {
          baseline: 85,
          peak: 120,
          variability: 15,
          spikeProbability: 0.05,
          sustainedElevation: 0.2,
          criticalDurationMs: 60000,
          highDurationMs: 300000,
          moderateDurationMs: 600000
        },
        temperatureProfile: {
          baseline: 37.0,
          peak: 37.5,
          riseRate: 0.10,
          deltaThreshold: 0.5,
          criticalDurationMs: 60000,
          highDurationMs: 300000,
          moderateDurationMs: 600000
        },
        movementProfile: { activityLevel: 'MODERATE', fallRisk: 0, inactivityPeriods: false, baseAcceleration: { x:2.5, y:2.0, z:2.8 } },
        environmentalFactors: { ambientTemp: 0, humidity: 0, airQuality: 100 }
      },

      'multi_hazard_extreme': {
        id: 'multi_hazard_extreme',
        name: '⚡ Multi-Hazard Extreme Emergency',
        description: 'ALL CRITICAL: HR + Temp + Air Quality + Fall',
        duration: 60,
        heartRateProfile: {
          baseline: 100,
          peak: 220,
          variability: 25,
          spikeProbability: 0.30,
          sustainedElevation: 0.9,
          criticalDurationMs: 60000,
          highDurationMs: 300000,
          moderateDurationMs: 600000
        },
        temperatureProfile: {
          baseline: 37.7,
          peak: 40.3,
          riseRate: 0.44,
          deltaThreshold: 2.6,
          criticalDurationMs: 60000,
          highDurationMs: 300000,
          moderateDurationMs: 600000
        },
        movementProfile: { activityLevel: 'EXTREME', fallRisk: 0.12, inactivityPeriods: false, baseAcceleration: { x:30.0, y:25.0, z:28.0 } },
        environmentalFactors: { ambientTemp: 0, humidity: 0, airQuality: 100 }
      }
    };
  }

  // Start continuous simulation for a firefighter
  startSimulation = async (req, res) => {
    try {
      const { firefighterId, firefighterIds, scenarioId } = req.body;
      
      if (!scenarioId) {
        return res.status(400).json({
          success: false,
          message: 'scenarioId is required'
        });
      }

      // Handle both single firefighter and multiple firefighters
      let fighterIds = [];
      if (firefighterIds && Array.isArray(firefighterIds)) {
        fighterIds = firefighterIds;
      } else if (firefighterId) {
        fighterIds = [firefighterId];
      } else {
        return res.status(400).json({
          success: false,
          message: 'firefighterId or firefighterIds are required'
        });
      }

      if (fighterIds.length === 0) {
        return res.status(400).json({
          success: false,
          message: 'At least one firefighter ID is required'
        });
      }

      const scenario = await this.getScenarioById(scenarioId);
      if (!scenario) {
        return res.status(404).json({
          success: false,
          message: 'Scenario not found'
        });
      }

      const results = [];
      const errors = [];

      for (const fighterId of fighterIds) {
        try {
          // Check if simulation is already running
          if (this.activeSimulations.has(fighterId)) {
            errors.push({
              firefighterId: fighterId,
              error: 'Simulation already running for this firefighter'
            });
            continue;
          }

          const firefighter = await Firefighter.findById(fighterId);
          if (!firefighter) {
            errors.push({
              firefighterId: fighterId,
              error: 'Firefighter not found'
            });
            continue;
          }

          // Initialize simulation
          this.activeSimulations.set(fighterId, {
            firefighter,
            scenario,
            startTime: new Date(),
            dataPoints: 0
          });

          this.startDataGeneration(fighterId, req);

          results.push({
            firefighterId: fighterId,
            firefighterName: `${firefighter.firstName} ${firefighter.lastName}`,
            scenario: scenario.name,
            duration: scenario.duration,
            status: 'started'
          });

        } catch (error) {
          console.error(`❌ Error starting simulation for firefighter ${fighterId}:`, error);
          errors.push({
            firefighterId: fighterId,
            error: error.message
          });
        }
      }

      const successCount = results.length;
      const errorCount = errors.length;

      if (successCount === 0) {
        return res.status(400).json({
          success: false,
          message: 'Failed to start any simulations',
          errors
        });
      }

      res.json({
        success: true,
        message: `Started simulations for ${successCount} firefighter(s)${errorCount > 0 ? `, ${errorCount} failed` : ''}`,
        data: {
          started: results,
          errors: errors.length > 0 ? errors : undefined,
          summary: {
            total: fighterIds.length,
            started: successCount,
            failed: errorCount
          }
        }
      });

    } catch (error) {
      console.error('❌ Error starting simulation:', error);
      res.status(500).json({
        success: false,
        message: 'Failed to start simulation',
        error: error.message
      });
    }
  };

  // Stop simulation
  stopSimulation = async (req, res) => {
    try {
      const { firefighterId } = req.params;
      
      if (!this.activeSimulations.has(firefighterId)) {
        return res.status(404).json({
          success: false,
          message: 'No active simulation found for this firefighter'
        });
      }

      // Clear interval and remove from active simulations
      const interval = this.simulationIntervals.get(firefighterId);
      if (interval) {
        clearInterval(interval);
        this.simulationIntervals.delete(firefighterId);
      }
      
      const simulation = this.activeSimulations.get(firefighterId);
      this.activeSimulations.delete(firefighterId);

      res.json({
        success: true,
        message: 'Simulation stopped successfully',
        data: {
          firefighterId,
          dataPointsGenerated: simulation.dataPoints,
          duration: Math.round((new Date() - simulation.startTime) / 1000)
        }
      });

    } catch (error) {
      console.error('❌ Error stopping simulation:', error);
      res.status(500).json({
        success: false,
        message: 'Failed to stop simulation',
        error: error.message
      });
    }
  };

  // Start data generation for a firefighter
  startDataGeneration(firefighterId, req = null) {
    const simulation = this.activeSimulations.get(firefighterId);
    if (!simulation) return;

    const { firefighter, scenario } = simulation;
    let dataPointCount = 0;

    const interval = setInterval(async () => {
      try {
        const elapsedMinutes = (new Date() - simulation.startTime) / (1000 * 60);
        
        console.log(`🎬 DEBUG: Generating data for scenario "${scenario.id}" (${scenario.name}) - elapsed: ${elapsedMinutes.toFixed(1)}min`);
        
        // Stop simulation if duration exceeded
        if (elapsedMinutes >= scenario.duration) {
          clearInterval(interval);
          this.simulationIntervals.delete(firefighterId);
          this.activeSimulations.delete(firefighterId);
          console.log(`✅ Simulation completed for ${firefighter.firstName} after ${scenario.duration} minutes`);
          return;
        }

        // Handle communication failure scenarios differently
        if (scenario.communicationFailure) {
          console.log(`📡 DEBUG: Communication failure scenario - generating COMMUNICATION_LOST alert only`);
          
          // Generate only communication failure alert
          const communicationAlert = new Alert({
            firefighterId: firefighter._id,
            type: 'COMMUNICATION_LOST',
            severity: 'critical',
            title: 'Communication System Failure',
            priority: 9,
            message: `CRITICAL: Communication lost with ${firefighter.firstName} ${firefighter.lastName} - Last known location required for immediate response`,
            status: 'active',
            triggeredAt: new Date(),
            metadata: {
              scenario: scenario.id,
              elapsedMinutes: elapsedMinutes.toFixed(1),
              dataPointNumber: ++dataPointCount,
              communicationFailure: true,
              lastKnownStatus: 'Active duty - Communication system malfunction',
              recommendedAction: 'IMMEDIATE: Establish visual contact - Deploy backup communication - Initiate emergency protocols',
              evacuationRequired: true,
              emergencyResponse: true
            }
          });

          await communicationAlert.save();
          console.log(`📡 Generated COMMUNICATION_LOST alert for ${firefighter.firstName}`);
          
          // Emit communication failure alert
          if (req && req.app && req.app.get('socketio')) {
            req.app.get('socketio').emit('communicationFailure', {
              firefighterId,
              alert: communicationAlert,
              status: 'communication_lost'
            });
            console.log(`📡 Emitted communication failure alert via Socket.IO for firefighter ${firefighterId}`);
          }
          
          return; // Don't generate sensor data for communication failures
        }

        // Generate realistic vitals with cache-aware logic
        const vitals = await this.calculateRealisticVitals(scenario, elapsedMinutes, firefighter);
        
        // Debug logging for critical scenarios
        if (['immobility_scenario', 'inactivity_scenario', 'heat_exhaustion'].includes(scenario.id)) {
          console.log(`🔍 DEBUG: ${scenario.id} vitals - HR: ${vitals.heartRate}, Temp: ${vitals.temperature}°C, AQ: ${vitals.airQuality}, Acceleration: ${vitals.acceleration.toFixed(2)}g`);
          
          // Special debug for inactivity scenarios
          if (['immobility_scenario', 'inactivity_scenario'].includes(scenario.id)) {
            console.log(`🚫 DEBUG: INACTIVITY SCENARIO - Acceleration: ${vitals.acceleration.toFixed(2)}g (target: <0.2g for INACTIVITY_DETECTED)`);
          }
        }
        
        // Create sensor data entry
        // Convert numeric air quality to enum value with debug logging
        let airQualityEnum = 'good';
        if (vitals.airQuality <= 25) {
          airQualityEnum = 'hazardous';
        } else if (vitals.airQuality <= 50) {
          airQualityEnum = 'poor';
        } else if (vitals.airQuality <= 75) {
          airQualityEnum = 'moderate';
        }
        
        console.log(`💨 DEBUG: Air quality conversion - numeric: ${vitals.airQuality}% → enum: ${airQualityEnum}`);

        // Map scenario activity level to SensorData enum
        const activityLevelMap = {
          'LOW': 'light',
          'MODERATE': 'moderate', 
          'HIGH': 'vigorous',
          'EXTREME': 'extreme'
        };
        const activityLevel = activityLevelMap[scenario.movementProfile.activityLevel] || 'moderate';

        const sensorData = new SensorData({
          firefighterId: firefighter._id,
          heartRate: vitals.heartRate,
          bodyTemperature: vitals.temperature,
          airQuality: airQualityEnum,
          movement: {
            accelerometer: {
              x: vitals.acceleration * 0.6, // Distribute acceleration across axes
              y: vitals.acceleration * 0.8,
              z: vitals.acceleration * 0.7
            },
            activityLevel: activityLevel
          },
          timestamp: new Date(),
          isSimulated: true,
          metadata: {
            scenario: scenario.id,
            elapsedMinutes: elapsedMinutes.toFixed(1),
            dataPointNumber: ++dataPointCount,
            numericAirQuality: vitals.airQuality,
            cacheAware: true // Flag for cache-aware processing
          }
        });

        // ==== EQUIPMENT FAILURE LOGIC - ONLY FOR EQUIPMENT FAILURE SCENARIO ====
        // This is the SINGLE place where equipment failures are handled
        // Ensure equipmentStatus is only set for equipment failure scenarios
        console.log(`🔍 DEBUG: Equipment check - scenario.id: "${scenario.id}", is equipment_failure_scenario: ${scenario.id === 'equipment_failure_scenario'}`);
        if (scenario.id === 'equipment_failure_scenario') {
          const shouldTriggerFailure = this.checkEquipmentFailure(scenario, vitals, elapsedMinutes);
          console.log(`🔍 DEBUG: Equipment failure check result: ${shouldTriggerFailure}`);
          if (shouldTriggerFailure) {
            sensorData.equipmentStatus = {
              scbaFailure: {
                type: 'pressure_loss',
                message: 'SCBA pressure loss detected - backup air supply required',
                sensorReading: Math.floor(Math.random() * 50) + 10 // Random low pressure reading
              }
            };
            console.log(`🛡️ Equipment failure injected into sensor data for ${firefighter.firstName} - SCBA failure will be processed by AlertController`);
          }
        } else {
          console.log(`🔍 DEBUG: Skipping equipment failure logic for non-equipment scenario: ${scenario.id}`);
        }
        // NOTE: equipmentStatus remains undefined for all other scenarios (default state)
        // ==== END EQUIPMENT FAILURE LOGIC ====

        // Save sensor data to database
        await sensorData.save();
        simulation.dataPoints++;

        // Update cache state before alert processing
        await alertCacheService.updateFirefighterState(firefighterId, {
          currentHR: vitals.heartRate,
          currentTemp: vitals.temperature,
          currentActivity: vitals.acceleration,
          currentAirQuality: vitals.airQuality,
          lastSensorUpdate: Date.now(),
          scenarioId: scenario.id,
          elapsedMinutes: elapsedMinutes
        });

        console.log(`📊 Saved sensor data for ${firefighter.firstName} - DataPoint #${dataPointCount}`);

        // Process alerts through AlertController (scenario-agnostic)
        // AlertController will ONLY see equipmentStatus if scenario.id === 'equipment_failure_scenario'
        console.log(`🔍 DEBUG: Sending sensor data to AlertController for scenario "${scenario.id}"`);
        console.log(`🔍 DEBUG: equipmentStatus present: ${!!sensorData.equipmentStatus}`);
        if (sensorData.equipmentStatus) {
          console.log(`🔍 DEBUG: equipmentStatus content:`, sensorData.equipmentStatus);
        }
        const generatedAlerts = await AlertController.checkAndCreateAlerts(sensorData, firefighter);
        
        if (generatedAlerts && generatedAlerts.length > 0) {
          console.log(`🚨 Generated ${generatedAlerts.length} alert(s) for ${firefighter.firstName}:`, 
                     generatedAlerts.map(a => `${a.type} (${a.severity})`));
          
          // Emit alerts with enhanced metadata
          if (req && req.app && req.app.get('socketio')) {
            generatedAlerts.forEach(alert => {
              const enhancedAlert = {
                ...alert.toObject(),
                simulation: {
                  scenarioId: scenario.id,
                  scenarioName: scenario.name,
                  elapsedMinutes: elapsedMinutes.toFixed(1),
                  dataPoint: dataPointCount
                }
              };
              req.app.get('socketio').emit('newAlert', enhancedAlert);
            });
          }
        } else {
          console.log(`✅ No alerts generated for ${firefighter.firstName} - vitals within acceptable range`);
        }

        // Emit real-time updates via Socket.IO if available
        if (req && req.app && req.app.get('socketio')) {
          req.app.get('socketio').emit('sensorDataUpdate', {
            firefighterId,
            data: sensorData,
            alerts: generatedAlerts || []
          });
          console.log(`📡 Emitted real-time update via Socket.IO for firefighter ${firefighterId}`);
        } else {
          console.log(`❌ Socket.IO not available for real-time updates - req.app:`, !!req?.app, 'socketio:', !!req?.app?.get('socketio'));
        }

      } catch (error) {
        console.error(`❌ Error generating simulation data for ${firefighterId}:`, error.message);
        console.error(`Stack trace:`, error.stack);
        // Don't stop the interval, just log the error
      }
    }, 10000); // Generate data every 10 seconds

    this.simulationIntervals.set(firefighterId, interval);
  }

  // Get simulation statistics with cache integration
  getSimulationStatistics = async (req, res) => {
    try {
      const { timeframe = '1h' } = req.query;
      
      // Get cache statistics for active simulations
      const activeSimulationData = [];
      for (const [firefighterId, simulation] of this.activeSimulations) {
        const firefighterState = await alertCacheService.getFirefighterState(firefighterId);
        const trends = await alertCacheService.getSensorTrends(firefighterId, 5);
        
        activeSimulationData.push({
          firefighterId,
          firefighter: {
            firstName: simulation.firefighter.firstName,
            lastName: simulation.firefighter.lastName,
            badgeNumber: simulation.firefighter.badgeNumber
          },
          scenario: {
            id: simulation.scenario.id,
            name: simulation.scenario.name,
            description: simulation.scenario.description
          },
          startTime: simulation.startTime,
          dataPoints: simulation.dataPoints,
          state: firefighterState,
          trends: trends
        });
      }

      // Get overall simulation statistics
      const stats = {
        activeSimulations: this.activeSimulations.size,
        totalDataPoints: Array.from(this.activeSimulations.values())
          .reduce((sum, sim) => sum + sim.dataPoints, 0),
        scenarios: Object.keys(this.scenarios).length,
        activeSimulationData,
        cacheHealth: await alertCacheService.healthCheck(),
        timestamp: new Date().toISOString()
      };

      res.json({
        success: true,
        data: stats
      });
    } catch (error) {
      console.error('Error getting simulation statistics:', error);
      res.status(500).json({
        success: false,
        message: 'Failed to get simulation statistics',
        error: error.message
      });
    }
  };

  // Get scenario by ID
  async getScenarioById(scenarioId) {
    console.log(`🔍 Looking for scenario: ${scenarioId}`);
    console.log(`📋 Available scenarios: ${Object.keys(this.scenarios).join(', ')}`);
    
    const scenario = this.scenarios[scenarioId];
    if (scenario) {
      console.log(`✅ Found scenario: ${scenario.name}`);
      return scenario;
    } else {
      console.log(`❌ Scenario ${scenarioId} not found`);
      return null;
    }
  }

  // Helper function to manage sustained heart rate violations with persistent state
  async manageSustainedHeartRate(firefighterId, currentHR, hrProfile, scenario) {
    // Track heart rate threshold violations with persistent state
    const thresholds = [
      { level: 'critical', threshold: 200, sustainValue: 205, durationMs: hrProfile.criticalDurationMs, holdMs: 120000 },
      { level: 'high', threshold: 185, sustainValue: 190, durationMs: hrProfile.highDurationMs, holdMs: 180000 },
      { level: 'moderate', threshold: 150, sustainValue: 155, durationMs: hrProfile.moderateDurationMs, holdMs: 300000 }
    ];
    
    for (const { level, threshold, sustainValue, durationMs, holdMs } of thresholds) {
      const isOverThreshold = currentHR >= threshold;
      
      // ALWAYS track threshold violations regardless of scenario peak
      await alertCacheService.trackThresholdViolation(
        firefighterId,
        `heartRate_${level}`,
        isOverThreshold,
        { hr: currentHR, threshold, sustainValue }
      );
      
      // Get the current violation duration
      const violationDurationMs = await alertCacheService.getThresholdViolationDuration(
        firefighterId,
        `heartRate_${level}`
      );
      
      console.log(`🔍 DEBUG: ${level} HR violation - current: ${currentHR}, threshold: ${threshold}, duration: ${violationDurationMs}ms (target: ${durationMs}ms), isViolation: ${isOverThreshold}`);
      
      // Check if we should sustain the heart rate
      if (isOverThreshold && violationDurationMs >= durationMs && violationDurationMs < durationMs + holdMs) {
        console.log(`🚨 DEBUG: SUSTAINING ${level.toUpperCase()} HR at ${sustainValue} bpm (violation duration: ${violationDurationMs}ms)`);
        return Math.max(currentHR, sustainValue);
      }
    }
    
    return currentHR; // No sustained adjustment needed
  }

  // Calculate realistic vitals with persistent sustained duration logic and zero environmental noise
  async calculateRealisticVitals(scenario, elapsedMinutes, firefighter) {
    const progress = Math.min(elapsedMinutes / scenario.duration, 1);

    console.log(`🔬 DEBUG: calculateRealisticVitals for scenario ${scenario.id}, elapsed: ${elapsedMinutes.toFixed(1)}min, progress: ${(progress * 100).toFixed(1)}%`);

    // HEART RATE CALCULATION WITH PERSISTENT SUSTAINED DURATION LOGIC
    const baseHR = scenario.heartRateProfile.baseline;
    const peakHR = scenario.heartRateProfile.peak;
    const hrVariability = scenario.heartRateProfile.variability;
    
    // Progressive heart rate calculation - removed environmental effects
    let progressionExponent = 0.2; // Default progression
    
    // More aggressive progression for scenarios designed to test specific thresholds
    if (['medical_emergency_scenario', 'multi_hazard_extreme'].includes(scenario.id)) {
      progressionExponent = 0.1;
      console.log(`🚨 DEBUG: Using aggressive progression (${progressionExponent}) for critical scenario ${scenario.id}`);
    } else if (['routine_training', 'search_rescue', 'heat_exhaustion'].includes(scenario.id)) {
      // Training scenarios need faster progression to reach thresholds for testing
      progressionExponent = 0.15;
      console.log(`🎯 DEBUG: Using accelerated progression (${progressionExponent}) for training scenario ${scenario.id}`);
    }
    
    let progressiveHR = baseHR + (peakHR - baseHR) * Math.pow(progress, progressionExponent);
    
    // Minimum threshold boost for training scenarios to ensure they reach alert levels
    if (scenario.id === 'routine_training' && elapsedMinutes >= 1.0 && progressiveHR < 152) {
      // Boost to cross moderate threshold after 1 minute for testing
      progressiveHR = Math.max(progressiveHR, 152 + (elapsedMinutes - 1.0) * 3);
      console.log(`🎯 DEBUG: Applied training boost - progressiveHR now ${progressiveHR.toFixed(1)}`);
    } else if (scenario.id === 'search_rescue' && elapsedMinutes >= 1.0 && progressiveHR < 152) {
      // Boost to cross moderate threshold for search & rescue
      progressiveHR = Math.max(progressiveHR, 152 + (elapsedMinutes - 1.0) * 2);
      console.log(`🔍 DEBUG: Applied search rescue boost - progressiveHR now ${progressiveHR.toFixed(1)}`);
    } else if (scenario.id === 'heat_exhaustion' && elapsedMinutes >= 0.5 && progressiveHR < 185) {
      // Boost to high threshold quickly for heat exhaustion testing
      progressiveHR = Math.max(progressiveHR, 185 + (elapsedMinutes - 0.5) * 4);
      console.log(`🌡️ DEBUG: Applied heat exhaustion boost - progressiveHR now ${progressiveHR.toFixed(1)}`);
    } else if (scenario.id === 'wildfire_suppression' && elapsedMinutes >= 1.0 && progressiveHR < 152) {
      // Boost to moderate threshold for wildfire suppression
      progressiveHR = Math.max(progressiveHR, 152 + (elapsedMinutes - 1.0) * 2);
      console.log(`🔥 DEBUG: Applied wildfire suppression boost - progressiveHR now ${progressiveHR.toFixed(1)}`);
    }
    
    // Natural variability only (no fatigue or environmental effects)
    // Reduce variability for training scenarios to ensure consistent threshold crossing
    let effectiveVariability = hrVariability;
    if (['routine_training', 'search_rescue', 'heat_exhaustion', 'wildfire_suppression'].includes(scenario.id)) {
      effectiveVariability = Math.min(hrVariability * 0.5, 5); // Reduce variability by half, max 5 bpm
      console.log(`🎯 DEBUG: Reduced HR variability for training scenario - original: ${hrVariability}, effective: ${effectiveVariability}`);
    }
    
    const variabilityNoise = (Math.random() - 0.5) * effectiveVariability;
    
    let heartRate = Math.round(progressiveHR + variabilityNoise);
    heartRate = Math.max(60, Math.min(250, heartRate));
    
    // Apply sustained heart rate logic with persistent state tracking
    heartRate = await this.manageSustainedHeartRate(firefighter._id.toString(), heartRate, scenario.heartRateProfile, scenario);
    
    console.log(`💓 DEBUG: HR calculation - base: ${baseHR}, peak: ${peakHR}, progressive: ${progressiveHR.toFixed(1)}, final: ${heartRate}`);

    // TEMPERATURE CALCULATION - IMMEDIATE ALERTS (NO DURATION GATING)
    const baseTemp = scenario.temperatureProfile.baseline;
    const peakTemp = scenario.temperatureProfile.peak;
    const riseRate = scenario.temperatureProfile.riseRate;
    
    // Clean temperature rise calculation (baseline + riseRate * elapsed)
    let tempIncrease = riseRate * elapsedMinutes;
    if (tempIncrease > (peakTemp - baseTemp)) {
      tempIncrease = peakTemp - baseTemp;
    }
    
    let temperature = baseTemp + tempIncrease;
    
    // Temperature boost for training scenarios to reach alert thresholds
    if (scenario.id === 'routine_training' && elapsedMinutes >= 3.0 && temperature < 38.6) {
      // Moderate boost to stay within HIGH range (38.5-38.9°C) for routine training
      temperature = Math.max(temperature, 38.6 + (elapsedMinutes - 3.0) * 0.02);
      temperature = Math.min(temperature, 38.8); // Cap at 38.8°C to avoid critical alerts
      console.log(`🎯 DEBUG: Applied training temp boost - temperature now ${temperature.toFixed(1)}°C (capped at 38.8°C)`);
    } else if (scenario.id === 'search_rescue' && elapsedMinutes >= 2.0 && temperature < 37.8) {
      // Boost to approach moderate temperature threshold but stay below critical delta
      temperature = Math.max(temperature, 37.8 + (elapsedMinutes - 2.0) * 0.01);
      temperature = Math.min(temperature, 37.9); // Stay below critical delta threshold
      console.log(`🔍 DEBUG: Applied search rescue temp boost - temperature now ${temperature.toFixed(1)}°C`);
    } else if (['heat_exhaustion', 'wildfire_suppression'].includes(scenario.id) && elapsedMinutes >= 1.0 && temperature < 39.0) {
      // Boost to critical threshold quickly for heat scenarios
      temperature = Math.max(temperature, 39.0 + (elapsedMinutes - 1.0) * 0.1);
      console.log(`🌡️ DEBUG: Applied heat scenario temp boost - temperature now ${temperature.toFixed(1)}°C`);
    }
    
    // Special override for wildfire - ensure it starts at critical temperature immediately
    if (scenario.id === 'wildfire_suppression') {
      const beforeOverride = temperature;
      temperature = Math.max(temperature, 39.0); // Never go below critical threshold
      console.log(`🔥 DEBUG: Wildfire override - before: ${beforeOverride.toFixed(1)}°C, after: ${temperature.toFixed(1)}°C (ensuring ≥39.0°C)`);
    }
    
    // Special handling for low-temperature scenarios - keep them low
    if (['immobility_scenario', 'inactivity_scenario', 'equipment_failure_scenario'].includes(scenario.id)) {
      temperature = Math.min(temperature, peakTemp);
      console.log(`🚫 DEBUG: Low-temp scenario - capping temperature at ${temperature.toFixed(1)}°C`);
    }
    
    // Minimal random variability only (no environmental effects)
    // Skip variability for wildfire to maintain stable critical temperature
    if (scenario.id !== 'wildfire_suppression') {
      temperature += (Math.random() - 0.5) * 0.1;
    }
    
    // Apply scenario-specific temperature caps to prevent inappropriate alerts
    if (scenario.id === 'routine_training') {
      // Hard cap for routine training to prevent critical alerts
      temperature = Math.min(temperature, 38.8);
      console.log(`🎯 DEBUG: Applied routine training temp cap - final temperature: ${temperature.toFixed(1)}°C (max 38.8°C)`);
    } else if (scenario.id === 'search_rescue') {
      // Cap search rescue below critical delta threshold (37.0 + 1.0 = 38.0)
      temperature = Math.min(temperature, 37.9);
    } else if (scenario.id === 'wildfire_suppression') {
      // Ensure wildfire stays in critical range
      temperature = Math.max(temperature, 39.0);
      console.log(`🔥 DEBUG: Applied wildfire temp cap - final temperature: ${temperature.toFixed(1)}°C (min 39.0°C)`);
    }
    
    // General safety bounds
    temperature = Math.max(35, Math.min(42, temperature));
    
    console.log(`🌡️ DEBUG: Temp calculation - base: ${baseTemp}, peak: ${peakTemp}, increase: ${tempIncrease.toFixed(2)}, final: ${temperature.toFixed(1)}°C (IMMEDIATE ALERTS)`);

    // MOVEMENT/ACCELERATION CALCULATION - No environmental effects
    const activityMultipliers = {
      'LOW': 1.8,
      'MODERATE': 3.5,
      'HIGH': 6.0,
      'EXTREME': 8.5
    };
    
    let acceleration;
    
    // Use baseAcceleration if defined for specific scenarios
    if (scenario.movementProfile.baseAcceleration) {
      const base = scenario.movementProfile.baseAcceleration;
      
      // Special handling for fall incident - high acceleration initially, then low after fall
      if (scenario.id === 'fall_incident') {
        if (progress < 0.2) {
          // Initial 20% - high acceleration for fall detection
          const totalBase = Math.sqrt(base.x * base.x + base.y * base.y + base.z * base.z);
          acceleration = totalBase + (Math.random() - 0.5) * 5.0;
          console.log(`🆘 DEBUG: Fall scenario - FALL PHASE - target: ${totalBase.toFixed(1)}g, final: ${acceleration.toFixed(2)}g`);
        } else {
          // After fall - very low acceleration for inactivity detection
          acceleration = 0.1 + (Math.random() - 0.5) * 0.08; // 0.06-0.14g range
          acceleration = Math.max(0.05, Math.min(0.19, acceleration)); // Keep below 0.2g threshold
          console.log(`🚫 DEBUG: Fall scenario - INACTIVITY PHASE - final: ${acceleration.toFixed(2)}g (post-fall immobility)`);
        }
      } else {
        // Standard baseAcceleration handling for other scenarios
        const totalBase = Math.sqrt(base.x * base.x + base.y * base.y + base.z * base.z);
        acceleration = totalBase + (Math.random() - 0.5) * 0.2; // ±0.1g variation
        
        // For inactivity scenarios, allow very low acceleration values
        if (['immobility_scenario', 'inactivity_scenario'].includes(scenario.id)) {
          acceleration = Math.max(0.02, Math.min(0.19, acceleration)); // Keep below 0.2g for inactivity
          console.log(`🚫 DEBUG: Inactivity scenario - x: ${base.x}, y: ${base.y}, z: ${base.z}, total: ${totalBase.toFixed(2)}g, final: ${acceleration.toFixed(3)}g (targeting <0.2g)`);
        } else {
          acceleration = Math.max(0.1, Math.min(50, acceleration));
          console.log(`📐 DEBUG: Using baseAcceleration - x: ${base.x}, y: ${base.y}, z: ${base.z}, total: ${totalBase.toFixed(2)}g, final: ${acceleration.toFixed(2)}g`);
        }
      }
    } else {
      // Use activity multipliers for scenarios without specific baseAcceleration
      acceleration = 1.0 + Math.random() * activityMultipliers[scenario.movementProfile.activityLevel];
      acceleration = Math.max(0.1, Math.min(50, acceleration));
      
      console.log(`🏃 DEBUG: Using activity multiplier - level: ${scenario.movementProfile.activityLevel}, final: ${acceleration.toFixed(2)}g`);
    }

    // AIR QUALITY - Use environmental factors directly (set to 100% for all scenarios)
    const envFactors = scenario.environmentalFactors;
    let airQuality = 100; // All scenarios use good air quality (placeholder - insufficient evidence for thresholds)
    
    // No air quality alerts - keeping as placeholder only
    console.log(`💨 DEBUG: Air quality - scenario: ${scenario.id}, airQuality: ${airQuality}% (placeholder only)`);

    const vitals = {
      heartRate,
      temperature: Math.round(temperature * 10) / 10,
      acceleration: Math.round(acceleration * 10) / 10,
      airQuality,
      tempDelta: temperature - baseTemp
    };

    console.log(`📊 DEBUG: Final vitals:`, vitals);
    return vitals;
  }

  // Check if equipment failure should be triggered - EXCLUSIVELY for equipment_failure_scenario
  checkEquipmentFailure(scenario, vitals, elapsedMinutes) {
    // STRICT GUARD: Equipment failures ONLY occur in the equipment failure scenario
    if (scenario.id !== 'equipment_failure_scenario') {
      console.log(`✅ DEBUG: Skipping equipment failure check for scenario ${scenario.id} - equipment failures only in equipment_failure_scenario`);
      return false;
    }

    const equipmentFailureRate = 0.35; // 35% chance for equipment failure scenario
    
    console.log(`🔧 DEBUG: Equipment failure check for ${scenario.id} - elapsed: ${elapsedMinutes.toFixed(1)}min, rate: ${equipmentFailureRate}`);

    // Equipment Failure Scenario: Time-based failures after 1 minute
    if (elapsedMinutes >= 1) {
      const shouldFail = Math.random() < equipmentFailureRate;
      console.log(`🛡️ DEBUG: Equipment failure scenario - elapsed: ${elapsedMinutes.toFixed(1)}min >= 1min, chance: ${equipmentFailureRate}, result: ${shouldFail ? 'FAILURE' : 'OK'}`);
      return shouldFail;
    }

    console.log(`✅ DEBUG: No equipment failure triggered for ${scenario.id} - time threshold not met (${elapsedMinutes.toFixed(1)}min < 1min)`);
    return false;
  }

  // Generate sensor data for testing
  generateSensorData = async (req, res) => {
    try {
      console.log('📊 Generating sensor data...');
      
      const { firefighterId, count = 10, scenario = 'normal' } = req.body;
      
      if (!firefighterId) {
        return res.status(400).json({
          success: false,
          message: 'firefighterId is required'
        });
      }

      // Verify firefighter exists
      const firefighter = await Firefighter.findById(firefighterId);
      if (!firefighter) {
        return res.status(404).json({
          success: false,
          message: 'Firefighter not found'
        });
      }

      const sensorDataPoints = [];
      const now = new Date();

      for (let i = 0; i < count; i++) {
        const timestamp = new Date(now.getTime() - (i * 10000)); // 10 second intervals
        
        // Generate realistic data based on scenario
        let heartRate, temperature, acceleration;
        
        switch (scenario) {
          case 'emergency':
            heartRate = Math.floor(Math.random() * 40) + 180; // 180-220
            temperature = Math.random() * 2 + 39; // 39-41°C
            acceleration = Math.random() * 15 + 5; // 5-20g
            break;
          case 'moderate':
            heartRate = Math.floor(Math.random() * 30) + 160; // 160-190
            temperature = Math.random() * 1 + 38.5; // 38.5-39.5°C
            acceleration = Math.random() * 10 + 2; // 2-12g
            break;
          default: // normal
            heartRate = Math.floor(Math.random() * 40) + 80; // 80-120
            temperature = Math.random() * 0.5 + 37.5; // 37.5-38°C
            acceleration = Math.random() * 3 + 0.5; // 0.5-3.5g
        }

        const sensorData = new SensorData({
          firefighterId,
          heartRate: Math.round(heartRate),
          bodyTemperature: Math.round(temperature * 10) / 10,
          movement: {
            accelerometer: {
              x: acceleration * 0.6,
              y: acceleration * 0.8,
              z: acceleration * 0.7
            },
            activityLevel: 'moderate'
          },
          airQuality: 'good',
          timestamp,
          isSimulated: true
        });

        await sensorData.save();
        sensorDataPoints.push(sensorData);
      }

      res.status(200).json({
        success: true,
        message: `Generated ${count} sensor data points`,
        data: sensorDataPoints,
        scenario
      });

    } catch (error) {
      console.error('❌ Error generating sensor data:', error);
      res.status(500).json({
        success: false,
        message: 'Failed to generate sensor data',
        error: error.message
      });
    }
  };

  // Get available scenarios
  getAvailableScenarios = async (req, res) => {
    try {
      console.log('📋 GET /scenarios - Returning available scenarios');
      
      // Return the scenario objects with their IDs and metadata
      const scenarioList = Object.keys(this.scenarios).map(id => ({
        id,
        name: this.scenarios[id].name,
        description: this.scenarios[id].description,
        duration: this.scenarios[id].duration
      }));
      
      console.log(`✅ Returning ${scenarioList.length} scenarios:`, scenarioList.map(s => s.name));
      
      res.json({
        success: true,
        data: scenarioList,
        count: scenarioList.length
      });
    } catch (error) {
      console.error('❌ Error getting scenarios:', error);
      res.status(500).json({
        success: false,
        message: 'Failed to get scenarios',
        error: error.message
      });
    }
  };

  // Start all simulations for active firefighters
  startAllSimulations = async (req, res) => {
    try {
      console.log('🚀 Starting simulations for all active firefighters...');
      
      const { scenarioId = 'routine_training' } = req.body;
      
      const activeFirefighters = await Firefighter.find({ 
        isActive: true, 
        onDuty: true 
      });

      if (activeFirefighters.length === 0) {
        return res.status(404).json({
          success: false,
          message: 'No active firefighters found'
        });
      }

      const results = [];
      for (const firefighter of activeFirefighters) {
        if (!this.activeSimulations.has(firefighter._id.toString())) {
          const scenario = await this.getScenarioById(scenarioId);
          if (scenario) {
            this.activeSimulations.set(firefighter._id.toString(), {
              firefighter,
              scenario,
              startTime: new Date(),
              dataPoints: 0
            });

            this.startDataGeneration(firefighter._id.toString(), req);

            results.push({
              firefighterId: firefighter._id,
              firefighterName: `${firefighter.firstName} ${firefighter.lastName}`,
              scenario: scenario.name
            });
          }
        }
      }

      res.json({
        success: true,
        message: `Started simulations for ${results.length} firefighters`,
        data: results
      });

    } catch (error) {
      console.error('❌ Error starting all simulations:', error);
      res.status(500).json({
        success: false,
        message: 'Failed to start all simulations',
        error: error.message
      });
    }
  };

  // Stop all active simulations
  stopAllSimulations = async (req, res) => {
    try {
      console.log('🛑 Stopping all active simulations...');
      
      const activeCount = this.activeSimulations.size;
      
      // Clear all intervals
      for (const [firefighterId, interval] of this.simulationIntervals) {
        clearInterval(interval);
      }
      
      // Clear all active simulations
      this.activeSimulations.clear();
      this.simulationIntervals.clear();

      res.json({
        success: true,
        message: `Stopped ${activeCount} active simulations`,
        data: { stoppedCount: activeCount }
      });

    } catch (error) {
      console.error('❌ Error stopping all simulations:', error);
      res.status(500).json({
        success: false,
        message: 'Failed to stop all simulations',
        error: error.message
      });
    }
  };

  // Get all active simulations
  getActiveSimulations = async (req, res) => {
    try {
      const activeSimulations = Array.from(this.activeSimulations.entries()).map(([firefighterId, simulation]) => {
        const elapsedSeconds = Math.round((new Date() - simulation.startTime) / 1000);
        const elapsedMinutes = Math.round(elapsedSeconds / 60);
        
        return {
          firefighterId,
          firefighterName: `${simulation.firefighter.firstName} ${simulation.firefighter.lastName}`,
          scenario: simulation.scenario.name,
          scenarioId: simulation.scenario.id,
          elapsedTime: elapsedSeconds,
          elapsedMinutes,
          dataPoints: simulation.dataPoints,
          duration: simulation.scenario.duration
        };
      });

      res.json({
        success: true,
        data: activeSimulations,
        count: activeSimulations.length
      });

    } catch (error) {
      console.error('❌ Error getting active simulations:', error);
      res.status(500).json({
        success: false,
        message: 'Failed to get active simulations',
        error: error.message
      });
    }
  };

  // Get simulation status for a specific firefighter
  getSimulationStatus = async (req, res) => {
    try {
      const { firefighterId } = req.params;
      
      const simulation = this.activeSimulations.get(firefighterId);
      
      if (!simulation) {
        return res.status(404).json({
          success: false,
          message: 'No active simulation found for this firefighter'
        });
      }

      const elapsedSeconds = Math.round((new Date() - simulation.startTime) / 1000);
      const elapsedMinutes = Math.round(elapsedSeconds / 60);

      res.json({
        success: true,
        data: {
          firefighterId,
          firefighterName: `${simulation.firefighter.firstName} ${simulation.firefighter.lastName}`,
          scenario: simulation.scenario.name,
          scenarioId: simulation.scenario.id,
          elapsedTime: elapsedSeconds,
          elapsedMinutes,
          dataPoints: simulation.dataPoints,
          duration: simulation.scenario.duration,
          progress: Math.round((elapsedMinutes / simulation.scenario.duration) * 100)
        }
      });

    } catch (error) {
      console.error('❌ Error getting simulation status:', error);
      res.status(500).json({
        success: false,
        message: 'Failed to get simulation status',
        error: error.message
      });
    }
  };

  // Create custom scenario (placeholder for future implementation)
  customScenario = async (req, res) => {
    try {
      res.status(501).json({
        success: false,
        message: 'Custom scenario creation not yet implemented'
      });
    } catch (error) {
      console.error('❌ Error in custom scenario:', error);
      res.status(500).json({
        success: false,
        message: 'Failed to create custom scenario',
        error: error.message
      });
    }
  };
}

export default new SimulationController();
