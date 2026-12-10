import {expect,it} from 'vitest';
import {FeedbackLedger,isNewRecord} from './score-feedback';

it('bounds rapid consecutive popups while retaining their deduplication IDs',()=>{
  const feedback = new FeedbackLedger();
  expect(feedback.push('1','rep',false,0)).toBe(true);
  expect(feedback.push('2','rep',false,250)).toBe(true);
  expect(feedback.push('3','rep',false,500)).toBe(true);
  expect(feedback.active(600).map(event=>event.id)).toEqual(['2','3']);
  expect(feedback.push('1','rep',false,700)).toBe(false);
  expect(feedback.active(1321)).toEqual([]);
  expect(feedback.push('2','rep',false,1400)).toBe(false);
});

it('confirms a pending event without restarting its popup, including repeated receipts',()=>{
  const feedback = new FeedbackLedger();
  expect(feedback.push('counter','counter',true,0)).toBe(true);
  expect(feedback.confirm('counter','counter',250)).toBe(true);
  expect(feedback.active(260)).toEqual([{id:'counter',kind:'counter',pending:false,expires:820}]);
  expect(feedback.confirm('counter','counter',500)).toBe(false);
  expect(feedback.active(821)).toEqual([]);
  expect(feedback.confirm('counter','counter',900)).toBe(false);
});

it('clears unresolved feedback on round reset and only awards a strict positive improvement',()=>{
  const feedback = new FeedbackLedger();
  feedback.push('objective-1','obstacle',true,0);
  feedback.clear();
  expect(feedback.active(100)).toEqual([]);
  expect(feedback.push('objective-1','obstacle',false,200)).toBe(true);
  expect(isNewRecord(0,0)).toBe(false);
  expect(isNewRecord(100,100)).toBe(false);
  expect(isNewRecord(100,99)).toBe(true);
});
