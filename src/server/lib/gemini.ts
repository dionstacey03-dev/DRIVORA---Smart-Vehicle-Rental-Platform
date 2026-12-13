import { GoogleGenAI, Type } from '@google/genai';
import type { ItineraryStop, LocationRecord, VehicleRecord } from '../types.ts';
import { AppError } from '../types.ts';
import { logger } from './logger.ts';

function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    throw new AppError(
      503,
      'AI_UNCONFIGURED',
      'GEMINI_API_KEY is not configured on the server. Add GEMINI_API_KEY in Settings > Secrets or Vercel Environment Variables.'
    );
  }

  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function buildFleetGroundingContext(
  vehicles: Array<VehicleRecord & { isAvailableForWindow?: boolean }>,
  locations: LocationRecord[]
): string {
  const locationLines = locations
    .map((l) => `- ${l.code}: ${l.name} (${l.city}, ${l.district}) · Hours: ${l.openingHours}`)
    .join('\n');

  const vehicleLines = vehicles
    .map((v) => {
      const avail =
        v.isAvailableForWindow === undefined
          ? v.status
          : v.isAvailableForWindow
            ? 'AVAILABLE_FOR_REQUESTED_DATES'
            : 'UNAVAILABLE_FOR_REQUESTED_DATES';
      return `- ID:${v.id} | ${v.year} ${v.make} ${v.model} | Category:${v.category?.name ?? 'Fleet'} | Location:${v.location?.code ?? ''} (${v.location?.city ?? ''}) | Rate:LKR ${v.dailyRateLkr}/day | Deposit:LKR ${v.securityDepositLkr} | Seats:${v.seats} | Luggage:${v.luggageCapacity} | Fuel:${v.fuelType} | Transmission:${v.transmission} | Status:${avail} | Features:${v.features.join(', ')}`;
    })
    .join('\n');

  return `VERIFIED DRIVORA SRI LANKA LOCATIONS:\n${locationLines}\n\nVERIFIED DRIVORA DATABASE FLEET:\n${vehicleLines}`;
}

export async function generateConciergeChatReply(params: {
  message: string;
  history?: Array<{ role: 'user' | 'assistant'; text: string }>;
  vehicles: Array<VehicleRecord & { isAvailableForWindow?: boolean }>;
  locations: LocationRecord[];
}): Promise<{ reply: string; suggestedVehicleIds: string[] }> {
  const ai = getGeminiClient();
  const context = buildFleetGroundingContext(params.vehicles, params.locations);

  const historyTranscript = (params.history ?? [])
    .slice(-8)
    .map((h) => `${h.role === 'user' ? 'Traveler' : 'Concierge'}: ${h.text}`)
    .join('\n');

  const prompt = `${context}\n\n${historyTranscript ? `Conversation so far:\n${historyTranscript}\n\n` : ''}Traveler inquiry: ${params.message}`;

  try {
    const response = await ai.models.generateContent({
      model: 'gemini-4-hydrogen',
      contents: prompt,
      config: {
        systemInstruction:
          'You are DRIVORA Sri Lanka’s mobility concierge. Answer concisely using ONLY the verified database fleet, LKR daily rates, and hub locations provided in context. Never invent vehicles, never quote unverified prices, and clearly note that you cannot confirm reservations, alter LKR pricing, modify payment status, or override vehicle availability—the traveler must complete reservation via DRIVORA’s atomic booking checkout.',
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            reply: {
              type: Type.STRING,
              description: 'Helpful, concise Sri Lankan travel and vehicle guidance grounded strictly in the provided fleet records.',
            },
            suggestedVehicleIds: {
              type: Type.ARRAY,
              items: { type: Type.STRING },
              description: 'Up to 3 matching vehicle IDs from the VERIFIED DRIVORA DATABASE FLEET.',
            },
          },
          required: ['reply', 'suggestedVehicleIds'],
        },
      },
    });

    const parsed = JSON.parse((response.text ?? '{}').trim()) as {
      reply?: string;
      suggestedVehicleIds?: string[];
    };

    const validIds = new Set(params.vehicles.map((v) => v.id));
    const filteredIds = (parsed.suggestedVehicleIds ?? []).filter((id) => validIds.has(id)).slice(0, 3);

    return {
      reply: parsed.reply || 'Please select your travel dates and preferred Sri Lanka hub to inspect real-time fleet availability.',
      suggestedVehicleIds: filteredIds,
    };
  } catch (error) {
    logger.error('gemini_chat_failed', {
      message: error instanceof Error ? error.message : 'Unknown Gemini error',
    });
    throw new AppError(
      502,
      'AI_UPSTREAM_ERROR',
      error instanceof Error ? error.message : 'Failed to reach Gemini API.'
    );
  }
}

export async function generateVehicleRecommendations(params: {
  tripSummary: string;
  passengers: number;
  luggageCount: number;
  routeRegion?: string;
  vehicles: Array<VehicleRecord & { isAvailableForWindow?: boolean }>;
  locations: LocationRecord[];
}): Promise<{
  summary: string;
  recommendations: Array<{
    vehicleId: string;
    fitReason: string;
    routeTip: string;
  }>;
}> {
  const ai = getGeminiClient();
  const availableOnly = params.vehicles.filter(
    (v) => v.status === 'AVAILABLE' && v.isAvailableForWindow !== false
  );
  const context = buildFleetGroundingContext(availableOnly, params.locations);

  const prompt = `${context}\n\nTraveler requirements:\n- Trip description: ${params.tripSummary}\n- Passengers: ${params.passengers}\n- Luggage pieces: ${params.luggageCount}\n- Preferred region/hub: ${params.routeRegion || 'Any Sri Lanka hub'}\n\nRecommend up to 3 vehicles strictly from the VERIFIED DRIVORA DATABASE FLEET above that fit passenger count, luggage capacity, and Sri Lankan road terrain.`;

  try {
    const response = await ai.models.generateContent({
      model: 'gemini-4-hydrogen',
      contents: prompt,
      config: {
        systemInstruction:
          'You are DRIVORA’s fleet recommendation engine for Sri Lanka. Select only vehicles present in the provided database list. Never alter prices, confirm bookings, or override availability.',
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            summary: {
              type: Type.STRING,
              description: '2-sentence route & vehicle suitability overview for this Sri Lankan itinerary.',
            },
            recommendations: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  vehicleId: { type: Type.STRING },
                  fitReason: { type: Type.STRING },
                  routeTip: { type: Type.STRING },
                },
                required: ['vehicleId', 'fitReason', 'routeTip'],
              },
            },
          },
          required: ['summary', 'recommendations'],
        },
      },
    });

    const parsed = JSON.parse((response.text ?? '{}').trim()) as {
      summary?: string;
      recommendations?: Array<{ vehicleId: string; fitReason: string; routeTip: string }>;
    };

    const validIds = new Set(availableOnly.map((v) => v.id));
    const safeRecs = (parsed.recommendations ?? [])
      .filter((r) => validIds.has(r.vehicleId))
      .slice(0, 3);

    return {
      summary: parsed.summary ?? 'Matched vehicles from available Sri Lankan fleet.',
      recommendations: safeRecs,
    };
  } catch (error) {
    logger.error('gemini_recommendations_failed', {
      message: error instanceof Error ? error.message : 'Unknown Gemini error',
    });
    throw new AppError(
      502,
      'AI_UPSTREAM_ERROR',
      error instanceof Error ? error.message : 'Failed to generate AI recommendations.'
    );
  }
}

export async function generateSriLankaTripPlan(params: {
  originCity: string;
  destinationCity: string;
  days: number;
  passengers: number;
  preferences?: string;
  maxDailyRateLkr?: number;
  vehicles: Array<VehicleRecord & { isAvailableForWindow?: boolean }>;
  locations: LocationRecord[];
}): Promise<{
  title: string;
  originCity: string;
  destinationCity: string;
  estimatedDays: number;
  estimatedBudgetLkr: number;
  aiNotes: string;
  aiDisclaimer: string;
  recommendedVehicleId: string | null;
  stops: ItineraryStop[];
}> {
  const ai = getGeminiClient();
  const availableOnly = params.vehicles.filter(
    (v) =>
      v.status === 'AVAILABLE' &&
      v.isAvailableForWindow !== false &&
      v.seats >= params.passengers &&
      (!params.maxDailyRateLkr || v.dailyRateLkr <= params.maxDailyRateLkr)
  );

  const context = buildFleetGroundingContext(
    availableOnly.length > 0 ? availableOnly : params.vehicles,
    params.locations
  );

  const prompt = `${context}\n\nPlan a ${params.days}-day Sri Lanka driving itinerary:\n- Origin: ${params.originCity}\n- Destination / Loop: ${params.destinationCity}\n- Passengers: ${params.passengers}\n- Preferences: ${params.preferences || 'Balanced scenic drive, rest stops, and realistic hill/highway pacing'}\n\nRequirements:\n1. Recommend at most ONE vehicleId strictly from VERIFIED DRIVORA DATABASE FLEET.\n2. Include day-by-day stops (accommodation area, scenic/rest highlights, fuel/EV charging guidance).\n3. Do NOT claim real-time traffic feeds or guaranteed travel minutes; frame duration and budget as AI estimates.`;

  try {
    const response = await ai.models.generateContent({
      model: 'gemini-4-hydrogen',
      contents: prompt,
      config: {
        systemInstruction:
          'You are DRIVORA Sri Lanka’s AI Trip & Route Planner. Only choose recommendedVehicleId from the provided VERIFIED DRIVORA DATABASE FLEET IDs. Explicitly treat travel times, fuel budgets, and stop suggestions as general AI planning estimates—never fabricate live traffic sensors or guarantee confirmed reservations.',
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            title: { type: Type.STRING },
            estimatedBudgetLkr: { type: Type.INTEGER },
            aiNotes: { type: Type.STRING },
            recommendedVehicleId: { type: Type.STRING },
            stops: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  day: { type: Type.INTEGER },
                  location: { type: Type.STRING },
                  highlights: { type: Type.STRING },
                  accommodationArea: { type: Type.STRING },
                  fuelOrChargeTip: { type: Type.STRING },
                },
                required: ['day', 'location', 'highlights', 'accommodationArea', 'fuelOrChargeTip'],
              },
            },
          },
          required: ['title', 'estimatedBudgetLkr', 'aiNotes', 'recommendedVehicleId', 'stops'],
        },
      },
    });

    const parsed = JSON.parse((response.text ?? '{}').trim()) as {
      title?: string;
      estimatedBudgetLkr?: number;
      aiNotes?: string;
      recommendedVehicleId?: string;
      stops?: ItineraryStop[];
    };

    const validPool = availableOnly.length > 0 ? availableOnly : params.vehicles;
    const validIds = new Set(validPool.map((v) => v.id));
    const safeVehicleId =
      parsed.recommendedVehicleId && validIds.has(parsed.recommendedVehicleId)
        ? parsed.recommendedVehicleId
        : validPool[0]?.id ?? null;

    return {
      title: parsed.title || `${params.originCity} to ${params.destinationCity} (${params.days} Days)`,
      originCity: params.originCity,
      destinationCity: params.destinationCity,
      estimatedDays: params.days,
      estimatedBudgetLkr: Math.max(0, Math.round(parsed.estimatedBudgetLkr ?? 0)),
      aiNotes: parsed.aiNotes || 'Verify road weather and hill-country visibility before departure.',
      aiDisclaimer:
        'AI Planning Estimate: Route timing, accommodation zones, and estimated budget are guidance only (not live GPS/traffic telemetry). Confirm vehicle rate at booking checkout.',
      recommendedVehicleId: safeVehicleId,
      stops: (parsed.stops ?? []).slice(0, params.days + 1),
    };
  } catch (error) {
    logger.error('gemini_trip_planner_failed', {
      message: error instanceof Error ? error.message : 'Unknown Gemini error',
    });
    throw new AppError(
      502,
      'AI_UPSTREAM_ERROR',
      error instanceof Error ? error.message : 'Failed to generate AI trip plan.'
    );
  }
}
