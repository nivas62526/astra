import { registerAs } from '@nestjs/config';

export default registerAs('tts', () => ({
  fishAudioApiKey: process.env.FISH_AUDIO_API_KEY ?? null,
  fishAudioVoiceId: process.env.FISH_AUDIO_VOICE_ID ?? null,
  fishAudioModel: process.env.FISH_AUDIO_MODEL ?? 's2.1-pro-free',
  fishAudioBaseUrl: process.env.FISH_AUDIO_BASE_URL ?? 'https://api.fish.audio',
}));
