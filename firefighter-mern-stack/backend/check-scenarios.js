console.log('🔍 COMPREHENSIVE SCENARIO ALIGNMENT CHECK');
console.log('==========================================');

const scenarios = [
  {id: 'routine_training', desc: 'Moderate HR (150-184) + High temp (38.5-38.9°C)', hrBase: 70, hrPeak: 170, tempBase: 37.0, tempPeak: 38.7, tempRate: 0.15, airQuality: 100},
  {id: 'structure_fire', desc: 'High temp (38.5-38.9°C) + High air quality (≤50%)', hrBase: 85, hrPeak: 140, tempBase: 37.0, tempPeak: 37.8, tempRate: 0.06, airQuality: 45},
  {id: 'heat_exhaustion', desc: 'Critical temp (≥39°C) + High HR (185-199)', hrBase: 95, hrPeak: 195, tempBase: 38.0, tempPeak: 39.2, tempRate: 0.50, airQuality: 100},
  {id: 'wildfire_suppression', desc: 'Critical temp (≥39°C)', hrBase: 85, hrPeak: 125, tempBase: 37.8, tempPeak: 39.5, tempRate: 0.40, airQuality: 100},
  {id: 'search_rescue', desc: 'Moderate temp (38.0-38.4°C) + HR (150-184)', hrBase: 80, hrPeak: 165, tempBase: 37.2, tempPeak: 38.3, tempRate: 0.15, airQuality: 100},
  {id: 'hazmat_response', desc: 'Critical air quality (≤25%)', hrBase: 85, hrPeak: 125, tempBase: 37.1, tempPeak: 37.4, tempRate: 0.05, airQuality: 20},
  {id: 'medical_emergency_scenario', desc: 'Critical HR (≥200)', hrBase: 170, hrPeak: 220, tempBase: 37.0, tempPeak: 37.2, tempRate: 0.02, airQuality: 100},
  {id: 'fall_incident', desc: 'Fall detection (>20g + >7g axis) + Inactivity (<0.2g)', hrBase: 85, hrPeak: 140, tempBase: 37.1, tempPeak: 37.4, tempRate: 0.05, movement: 'fall+inactivity'},
  {id: 'inactivity_scenario', desc: 'Movement <0.2g → sustained inactivity alert', hrBase: 85, hrPeak: 120, tempBase: 37.0, tempPeak: 37.2, tempRate: 0.02, movement: 'inactivity'},
  {id: 'equipment_failure_scenario', desc: 'SCBA and other gear failures', hrBase: 85, hrPeak: 140, tempBase: 37.0, tempPeak: 37.2, tempRate: 0.05, equipment: 'scba_failure'}
];

scenarios.forEach(s => {
  console.log('');
  console.log('📋 ' + s.id.toUpperCase().replace(/_/g, ' '));
  console.log('Target: ' + s.desc);
  
  // Test HR at 5 minutes
  const prog5 = Math.min(5/45, 1);
  let hr5 = s.hrBase + (s.hrPeak - s.hrBase) * Math.pow(prog5, 0.15);
  if(s.id === 'routine_training' && hr5 < 152) {
    hr5 = Math.max(hr5, 152 + (5-1.0)*3);
  } else if(s.id === 'search_rescue' && hr5 < 152) {
    hr5 = Math.max(hr5, 152 + (5-1.0)*2);
  } else if(s.id === 'heat_exhaustion' && hr5 < 185) {
    hr5 = Math.max(hr5, 185 + (5-0.5)*4);
  }
  
  // Test temp at 5 minutes  
  let temp5 = s.tempBase + s.tempRate * 5;
  if(temp5 > s.tempPeak) temp5 = s.tempPeak;
  if(s.id === 'routine_training' && temp5 < 38.6) {
    temp5 = Math.max(temp5, 38.6);
    temp5 = Math.min(temp5, 38.8);
  } else if(s.id === 'structure_fire' && temp5 < 38.5) {
    temp5 = Math.max(temp5, 38.5 + (5-2.0)*0.03);
    temp5 = Math.min(temp5, 38.9);
  } else if(s.id === 'search_rescue' && temp5 < 38.2) {
    temp5 = Math.max(temp5, 38.2 + (5-2.0)*0.02);
    temp5 = Math.min(temp5, 38.4);
  } else if(['heat_exhaustion','wildfire_suppression'].includes(s.id) && temp5 < 38.8) {
    temp5 = Math.max(temp5, 38.8 + (5-1.0)*0.1);
  }
  
  let alerts = [];
  if(hr5 >= 200) alerts.push('HR CRITICAL');
  else if(hr5 >= 185) alerts.push('HR HIGH'); 
  else if(hr5 >= 150) alerts.push('HR MODERATE');
  
  if(temp5 >= 39.0) alerts.push('TEMP CRITICAL');
  else if(temp5 >= 38.5) alerts.push('TEMP HIGH');
  else if(temp5 >= 38.0) alerts.push('TEMP MODERATE');
  
  if(s.airQuality <= 25) alerts.push('AIR CRITICAL');
  else if(s.airQuality <= 50) alerts.push('AIR HIGH');
  
  if(s.movement === 'fall+inactivity') alerts.push('FALL + INACTIVITY');
  if(s.movement === 'inactivity') alerts.push('INACTIVITY');
  if(s.equipment === 'scba_failure') alerts.push('SCBA MALFUNCTION');
  
  console.log('Generated: HR=' + hr5.toFixed(0) + 'bpm, Temp=' + temp5.toFixed(1) + '°C, AQ=' + (s.airQuality||100) + '%');
  console.log('Expected Alerts: ' + (alerts.length > 0 ? alerts.join(', ') : 'None within 5 min'));
  
  // Check alignment
  let aligned = true;
  let issues = [];
  
  if(s.desc.includes('Moderate HR') && hr5 < 150) {
    aligned = false;
    issues.push('HR too low for moderate threshold');
  }
  if(s.desc.includes('High HR') && hr5 < 185) {
    aligned = false; 
    issues.push('HR too low for high threshold');
  }
  if(s.desc.includes('Critical HR') && hr5 < 200) {
    aligned = false;
    issues.push('HR too low for critical threshold');
  }
  if(s.desc.includes('Critical temp') && temp5 < 39.0) {
    aligned = false;
    issues.push('Temp too low for critical threshold');
  }
  if(s.desc.includes('High temp') && temp5 < 38.5) {
    aligned = false;
    issues.push('Temp too low for high threshold');
  }
  if(s.desc.includes('Moderate temp') && temp5 < 38.0) {
    aligned = false;
    issues.push('Temp too low for moderate threshold');
  }
  
  console.log('Alignment: ' + (aligned ? '✅ GOOD' : '❌ ISSUES: ' + issues.join(', ')));
});

console.log('');
console.log('==========================================');
console.log('🎯 SUMMARY: Check above for any ❌ ISSUES');
