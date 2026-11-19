import { registerAs } from '@nestjs/config';

export default registerAs('trading', () => ({
  maxRiskPerTradeInr: Number(
    process.env.TRADING_MAX_RISK_PER_TRADE_INR ?? 5000,
  ),
}));
