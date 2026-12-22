import {expect, it} from 'vitest';
import {classifyRunOutcome, type RunClassificationInput} from '@bug-repro/shared';
import {checkTransaction, verifyChecks} from '../business.mjs';

const cart = {
  items:[{quantity:1,unitPrice:180000}], subtotal:180000, discount:0,
  couponCode:null, shippingFee:15000, total:195000
};
const sale = {path:'/api/coupon', code:'SALE10', step:2, cart};
const discounted = {...cart, couponCode:'SALE10', discount:18000, total:177000};
const checkout = {path:'/api/checkout', step:5, cart:discounted, orderCount:0};
const order = {orderId:'ORD-1234', discount:18000, total:177000, couponCode:'SALE10'};

function regression(path:string, checks:unknown[]) {
  const input: RunClassificationInput = {mode:'regression', observedErrors:[], signatures:[
    {kind:'network_error', urlPattern:path, httpStatus:500, messagePattern:''}
  ]};
  verifyChecks(input,checks);
  return classifyRunOutcome(input).regressionStatus;
}

it('checks discount and total independently of a successful HTTP response', () => {
  const result = checkTransaction(sale,200,{cart:discounted});
  expect(result).toEqual([{name:'SALE10', passed:true, step:2, expected:18000, actual:18000}]);
  for (const wrong of [{discount:0}, {couponCode:'SAVE20'}, {total:195000}, {shippingFee:0}]) {
    const checks = checkTransaction(sale,200,{cart:{...discounted,...wrong}});
    expect(regression(sale.path,checks)).toBe('different_error');
  }
});

it('verifies SAVE20 eligibility including the 300k boundary and express fee', () => {
  const save = {...sale, code:'SAVE20'};
  expect(checkTransaction(save,400,{cart})[0].passed).toBe(true);
  expect(checkTransaction(save,200,{cart})[0].passed).toBe(false);
  const eligible = {...cart, subtotal:300000, items:[{quantity:2,unitPrice:150000}], shippingFee:35000};
  const offer = {...save, cart:eligible};
  expect(checkTransaction(offer,400,{cart:eligible})[0].passed).toBe(false);
  expect(checkTransaction(offer,200,{cart:{...eligible, couponCode:'SAVE20',discount:60000,total:275000}})[0].passed).toBe(true);
});

it('requires a committed order and correct total even on HTTP 200', () => {
  const good = checkTransaction(checkout,200,{order},1);
  expect(good.map((c:{passed:boolean}) => c.passed)).toEqual([true,true]);
  expect(regression(checkout.path,good)).toBe('fixed');
  const wrong = checkTransaction(checkout,200,{order:{...order, total:195000}},1);
  expect(wrong.map((c:{passed:boolean}) => c.passed)).toEqual([true,false]);
  for (const failed of [wrong, [], checkTransaction(checkout,200,{order},0),
    checkTransaction(checkout,200,{},1),checkTransaction(checkout,500,{order},1)]) {
    expect(regression(checkout.path,failed)).toBe('different_error');
  }
});

it('never copies response bodies, unknown coupons or payment data into evidence', () => {
  expect(checkTransaction({...sale,code:'FAKE_PRIVATE'},200,{cart})).toEqual([]);
  const result = checkTransaction(checkout,200,{order:{...order, orderId:'FAKE_PRIVATE',total:'FAKE_PRIVATE'}},1);
  expect(JSON.stringify(result)).not.toContain('FAKE_PRIVATE');
  expect(result[1].actual).toBeNull();
});
