$ErrorActionPreference = "Stop"
$root="src\market-intelligence\technical\fibonacci\retracement"
New-Item -ItemType Directory -Force -Path $root | Out-Null

@'
import { FibonacciSwingPair } from '../swing/fibonacci-swing.types';

export interface FibonacciRetracementLevel {
  ratio:number; label:string; price:number;
  distanceFromPricePercentage:number;
  touched:boolean; crossed:boolean; broken:boolean; relevance:number;
}
export interface FibonacciRetracementResult {
  direction:'BULLISH'|'BEARISH';
  swingLow:number; swingHigh:number; currentPrice:number|null;
  levels:FibonacciRetracementLevel[];
  goldenZone:{lowerRatio:number;upperRatio:number;lowerPrice:number;upperPrice:number;centerPrice:number}|null;
  nearestLevel:FibonacciRetracementLevel|null;
  confidence:number;
}
'@ | Set-Content "$root\fibonacci-retracement.types.ts" -Encoding UTF8

@'
import { Injectable } from '@nestjs/common';
import { FibonacciSwingPair } from '../swing/fibonacci-swing.types';
import { FibonacciRetracementLevel,FibonacciRetracementResult } from './fibonacci-retracement.types';

export interface FibonacciRetracementOptions {
  ratios?:number[];
  goldenZoneLowerRatio?:number;
  goldenZoneUpperRatio?:number;
}
const DEFAULT_RATIOS=[0,0.236,0.382,0.5,0.618,0.786,1];

@Injectable()
export class FibonacciRetracementService {
  calculate(pair:FibonacciSwingPair,currentPrice:number|null=null,options:FibonacciRetracementOptions={}):FibonacciRetracementResult {
    const ratios=[...(options.ratios??DEFAULT_RATIOS)];
    const lower=options.goldenZoneLowerRatio??0.382;
    const upper=options.goldenZoneUpperRatio??0.618;
    this.validate(pair,ratios,lower,upper);
    const range=pair.high.price-pair.low.price;
    const levels=ratios.sort((a,b)=>a-b).map(r=>this.level(pair,r,currentPrice,range));
    const z1=this.price(pair,lower), z2=this.price(pair,upper);
    const goldenZone={lowerRatio:lower,upperRatio:upper,lowerPrice:this.round(Math.min(z1,z2)),upperPrice:this.round(Math.max(z1,z2)),centerPrice:this.round((z1+z2)/2)};
    const nearestLevel=currentPrice===null?null:[...levels].sort((a,b)=>Math.abs(a.price-currentPrice)-Math.abs(b.price-currentPrice))[0]??null;
    return {direction:pair.direction,swingLow:pair.low.price,swingHigh:pair.high.price,currentPrice,levels,goldenZone,nearestLevel,confidence:this.confidence(pair,levels.length,currentPrice)};
  }

  private level(ratio:number,price:number,currentPrice:number|null,range:number):FibonacciRetracementLevel {
    const distance=currentPrice===null||currentPrice===0?0:Math.abs((price-currentPrice)/currentPrice*100);
    const tolerance=range*0.001;
    const touched=currentPrice!==null&&Math.abs(currentPrice-price)<=tolerance;
    const crossed=currentPrice!==null&&(currentPrice>price||touched);
    const broken=currentPrice!==null&&currentPrice<price;
    const importance=(ratio===0.5||ratio===0.618)?20:(ratio===0.382||ratio===0.786)?10:0;
    const relevance=Math.min(100,this.round(35+importance+Math.max(0,20-distance)+(touched?25:0)));
    return {ratio,label:`${this.round(ratio*100)}%`,price:this.round(price),distanceFromPricePercentage:this.round(distance),touched,crossed,broken,relevance};
  }

  private price(pair:FibonacciSwingPair,ratio:number):number {
    const range=pair.high.price-pair.low.price;
    return pair.direction==='BULLISH'?pair.high.price-range*ratio:pair.low.price+range*ratio;
  }

  private confidence(pair:FibonacciSwingPair,count:number,current:number|null):number {
    let c=40+Math.min(30,pair.strength*0.3);
    if(count>=5)c+=15;
    if(current!==null)c+=15;
    return Math.min(100,Math.round(c));
  }

  private validate(pair:FibonacciSwingPair,ratios:number[],lower:number,upper:number):void {
    if(!pair?.low||!pair.high)throw new Error('A valid Fibonacci swing pair is required');
    if(pair.low.price<=0||pair.high.price<=0)throw new Error('Fibonacci anchor prices must be greater than zero');
    if(pair.low.price===pair.high.price)throw new Error('Fibonacci anchor prices must not be equal');
    if(!ratios.length||ratios.some(r=>!Number.isFinite(r)||r<0))throw new Error('Fibonacci ratios must be finite non-negative numbers');
    if(lower<0||upper<0||lower>=upper)throw new Error('Golden zone ratios must be ordered and non-negative');
  }

  private round(value:number):number{return Number(value.toFixed(8));}
}
'@ | Set-Content "$root\fibonacci-retracement.service.ts" -Encoding UTF8

@'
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
'@ | Set-Content "$root\fibonacci-retracement.service.spec.ts" -Encoding UTF8

Write-Host "MIE-005F-B Fibonacci Retracement files created successfully." -ForegroundColor Green
