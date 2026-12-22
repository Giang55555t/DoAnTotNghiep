import {expect, it} from 'vitest';
import {compareSteps, evaluate, summarize} from './metrics.mjs';

it('penalizes extra actions and incorrect fill values', () => {
  const expected = [{type:'navigate',target:'/cart'},{type:'fill',target:'code',value:'SALE10'}];
  const nav = {type:'navigate',url:'/cart'};
  const fill = {type:'fill',locator:{value:'code',unique:true},value:'SALE10'};
  const score = steps => compareSteps(expected,{startUrl:'http://localhost',steps});
  expect(score([nav,nav,fill])).toMatchObject({matched:2,denominator:3});
  expect(score([nav,{...fill,value:'SAVE20'}])).toMatchObject({matched:1,denominator:2});
  expect(score([fill,nav])).toMatchObject({matched:1,denominator:2});
});

it('requires the actual signature and positive evidence on the fixed version', () => {
  const run = {completed:true,events:['coupon-400'],flags:{}};
  expect(evaluate('BUG-04','buggy',run)).toBe(false);
  expect(evaluate('BUG-04','buggy',{...run,events:[...run.events,'invalid-save20']})).toBe(true);
  expect(evaluate('BUG-01','fixed',{...run,events:['sale10-ok','order-ok']})).toBe(false);
  expect(evaluate('BUG-02','fixed',{...run,events:[]})).toBe(false);
  expect(evaluate('BUG-03','fixed',{...run,flags:{stock:true}})).toBe(false);
});

it('retains failed attempts in the denominator and omits their latency from the median', () => {
  const buggy = {completed:true,durationMs:2,events:['promo-type-error'],flags:{}};
  const fixed = {completed:true,durationMs:5,events:[],flags:{promo:true}};
  const row = {id:'BUG-02',compiles:true,buggy,fixed};
  const failed = {completed:false,durationMs:5000,locatorTimeout:true};
  expect(summarize([row,{...row,buggy:failed,fixed:failed}])).toMatchObject({
    files:2, valid:1, reproduced:1, fixed:1, times:2, medianMs:3.5, locatorTimeouts:1
  });
});
