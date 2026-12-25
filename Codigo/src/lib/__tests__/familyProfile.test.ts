import {expect,it} from 'vitest';
import {familyProfile} from '../familyProfile';
it('solo personaliza el ID elegido, nunca un homónimo ni una coincidencia parcial',()=>{
  expect(familyProfile('1003',' 1003 ')).toBe(true);
  expect(familyProfile('100','1003')).toBe(false);
  expect(familyProfile('1002','')).toBe(false);
  expect(familyProfile('Ricardo Mosquera','1003')).toBe(false);
});
