// Plant configuration fields of the body of POST and PATCH /agrosmart (validated by preparePlantConfiguration)
export const plantConfigBodyProperties = {
    macAddress: { type: 'string' },
    soilMoisture: { type: ['number', 'null'] },
    targetHumidity: { type: 'number' },
    lightIntensity: { type: 'number' },
    temperatureMin: { type: 'number' },
    temperatureMax: { type: 'number' },
    lightDuration: { type: 'string' },
    lightColor: { type: 'string' },
    isTimeBasedIrrigationEnabled: { type: 'boolean' },
    wateringFrequency: { type: ['number', 'null'] },
    waterQuantity: { type: 'number' },
    isTimeBasedHumidificationEnabled: { type: 'boolean' },
    humidificationFrequency: { type: ['number', 'null'] },
    humidificationDuration: { type: ['number', 'null'] },
    timezone: { type: 'string', description: 'IANA timezone of lightDuration (e.g. "Europe/Rome")' },
};
