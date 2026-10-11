import { FibonacciRetracementService } from './fibonacci-retracement.service';
import { FibonacciSwingPair } from '../swing/fibonacci-swing.types';

function pair(direction:'BULLISH'|'BEARISH'):FibonacciSwingPair {
 const low={index:direction==='BULLISH'?1:5,timestamp:'2026-01-01T00:00:00.000Z',price:100,type:'SWING_LOW' as const,strength:80,leftBars:2,rightBars:2,confirmed:true};
 const high={index:direction==='BULLISH'?5:1,timestamp:'2026-01-05T00:00:00.000Z',price:150,type:'SWING_HIGH' as const,strength:90,leftBars:2,rightBars:2,confirmed:true};
 return {low,high,direction,range:50,rangePercentage:50,strength:85};
}
describe('FibonacciRetracementService',()=>{
 let service:FibonacciRetracementService;
 beforeEach(()=>service=new FibonacciRetracementService());

 it('calculates standard bullish levels',()=>{
  const r=service.calculate(pair('BULLISH'),125);
  expect(r.levels.find(x=>x.ratio===0.618)!.price).toBeCloseTo(119.1,8);
  expect(r.levels.find(x=>x.ratio===0.5)!.price).toBeCloseTo(125,8);
 });
 it('calculates standard bearish levels',()=>{
  const r=service.calculate(pair('BEARISH'),125);
  expect(r.levels.find(x=>x.ratio===0.618)!.price).toBeCloseTo(130.9,8);
 });
 it('detects nearest touched level',()=>{
  const r=service.calculate(pair('BULLISH'),125);
  expect(r.nearestLevel!.ratio).toBe(0.5);
  expect(r.nearestLevel!.touched).toBe(true);
 });
 it('creates golden zone',()=>{
  const r=service.calculate(pair('BULLISH'),125);
  expect(r.goldenZone!.lowerPrice).toBeCloseTo(119.1,8);
  expect(r.goldenZone!.upperPrice).toBeCloseTo(130.9,8);
 });
 it('supports custom ratios',()=>{
  const r=service.calculate(pair('BULLISH'),125,{ratios:[0,0.25,0.75,1]});
  expect(r.levels.map(x=>x.ratio)).toEqual([0,0.25,0.75,1]);
 });
 it('handles missing current price',()=>{
  const r=service.calculate(pair('BULLISH'));
  expect(r.nearestLevel).toBeNull();
  expect(r.levels.every(x=>!x.touched)).toBe(true);
 });
 it('rejects equal anchors',()=>{
  const p=pair('BULLISH');p.high.price=p.low.price;
  expect(()=>service.calculate(p)).toThrow('Fibonacci anchor prices must not be equal');
 });
 it('rejects invalid ratios',()=>{
  expect(()=>service.calculate(pair('BULLISH'),null,{ratios:[0.382,-0.618]})).toThrow('Fibonacci ratios must be finite non-negative numbers');
 });
 it('is deterministic',()=>{
  const p=pair('BULLISH');expect(service.calculate(p,123)).toEqual(service.calculate(p,123));
 });
});
