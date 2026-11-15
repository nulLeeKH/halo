import type { FeedbackIssue } from './feedback.js';
export interface DisplayEvent {
  id: string; title: string; start: string; end: string; allDay: boolean;
  location: string; source: string; color: string;
}
export interface Holiday { date: string; name: string }
export interface Weather {
  temperature: number; code: number; isDay: boolean; low: number; high: number;
  rain: number; precipitationType?: 'rain' | 'snow' | 'mixed'; date: string; observedAt: string;
}
export interface DataStatus {
  updatedAt: string | null; stale: boolean; error: string | null; issue?: FeedbackIssue;
}
export interface Photo { id: string; url: string; name: string; palette?: [string, string, string] }
export interface ScreenState {
  version: string; serverTime: string; errors: { path: string; message: string; issue?: FeedbackIssue }[];
  settings: {
    timezone: string; locale: string; rotation: number; layout: 'auto' | 'landscape' | 'portrait';
    weekStart: 'sunday' | 'monday'; dimOpacity: number; fit: 'contain' | 'cover'; fadeSeconds: number;
    todayLimit: number; tomorrowLimit: number; ambient?: 'palette' | 'off'; ambientStrength?: number;
  };
  photos: { current: Photo | null; next: Photo | null; changesAt: string };
  events: DisplayEvent[]; holidays: Holiday[]; weather: Weather | null;
  status: { weather: DataStatus; calendars: Record<string, DataStatus>; holidays: DataStatus; photos: string | null; photoIssue?: FeedbackIssue | null };
}
