import {ConflictException,ForbiddenException} from '@nestjs/common';
import {OrganizationUnitsService} from './organization-units.service';
describe('OrganizationUnitsService',()=>{
 const p={orgUnit:{findUnique:jest.fn(),findFirst:jest.fn(),update:jest.fn()},adminAccount:{findFirst:jest.fn()},adminOrgMembership:{findUnique:jest.fn(),create:jest.fn(),update:jest.fn()},$transaction:jest.fn()};
 const audit={recordWithinTransaction:jest.fn()}; let s:OrganizationUnitsService;
 beforeEach(()=>{jest.clearAllMocks();p.$transaction.mockImplementation(async(f:(tx:typeof p)=>unknown)=>f(p));s=new OrganizationUnitsService(p as never,audit as never);});
 it('blocks self designation',async()=>{await expect(s.assign('u','a','MANAGER','a')).rejects.toBeInstanceOf(ForbiddenException);expect(p.$transaction).not.toHaveBeenCalled();});
 it('blocks archiving a unit with active members',async()=>{p.orgUnit.findUnique.mockResolvedValue({id:'u',code:'OPS',status:'ACTIVE',memberships:[{}],children:[]});await expect(s.archive('u','a')).rejects.toBeInstanceOf(ConflictException);expect(p.orgUnit.update).not.toHaveBeenCalled();});
});