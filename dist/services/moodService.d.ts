import type { CreateMoodPayload, MoodEntryView } from '../types';
export declare function saveMoodEntry(userId: string, payload: CreateMoodPayload): Promise<MoodEntryView>;
export declare function getLatestMood(userId: string): Promise<MoodEntryView | null>;
export declare function getMoodHistory(userId: string, days?: number): Promise<MoodEntryView[]>;
//# sourceMappingURL=moodService.d.ts.map