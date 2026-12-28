const test = require('node:test');
const assert = require('node:assert/strict');
const { Reflector } = require('@nestjs/core');
const { OutletScopeInterceptor } = require('../dist/common/interceptors/outlet-scope.interceptor');
const { LegalDocsController } = require('../dist/modules/legal-docs/legal-docs.controller');
const { SanctionsController } = require('../dist/modules/sanctions/sanctions.controller');
const { RequestsController } = require('../dist/modules/requests/requests.controller');
const { BankChangesController } = require('../dist/modules/employees/bank-changes.controller');
const { EmployeeDocumentsController } = require('../dist/modules/employees/employee-documents.controller');
const { InspectionsController } = require('../dist/modules/inspections/inspections.controller');

const HR = { role: 'HR_ADMIN', outletScope: ['A'] };
const byEmployee = (outletId) => ({ findUnique: async () => ({ employee: { outletId } }) });
const own = (outletId) => ({ findUnique: async () => ({ outletId }) });
const prismaAt = (o) => ({
  bankAccountChange: byEmployee(o), employeeRequest: byEmployee(o), sanction: byEmployee(o),
  outletInspection: own(o), legalDocument: own(o), employeeProfile: own(o),
});
const run = (controller, user, prisma, req) =>
  new OutletScopeInterceptor(new Reflector(), prisma).intercept(
    { getType: () => 'http', getClass: () => controller, switchToHttp: () => ({ getRequest: () => ({ method: 'POST', params: {}, query: {}, body: {}, user, ...req }) }) },
    { handle: () => 'lolos' },
  );

const CASES = [
  [LegalDocsController, { params: { id: '1' } }],
  [LegalDocsController, { body: { employeeId: '1' } }],
  [SanctionsController, { params: { id: '1' } }],
  [RequestsController, { params: { id: '1' } }],
  [BankChangesController, { params: { id: '1' } }],
  [EmployeeDocumentsController, { params: { employeeId: '1', documentId: '2' } }],
  [InspectionsController, { params: { id: '1' } }],
];

test('admin yang dibatasi hanya bisa membuka data cabang izinnya', async () => {
  for (const [controller, req] of CASES) {
    await assert.rejects(run(controller, HR, prismaAt('B'), req), { status: 403 }, controller.name);
    assert.equal(await run(controller, HR, prismaAt('A'), req), 'lolos', controller.name);
    assert.equal(await run(controller, { role: 'HR_ADMIN', outletScope: [] }, prismaAt('B'), req), 'lolos', controller.name);
    assert.equal(await run(controller, { role: 'SUPER_ADMIN', outletScope: [] }, prismaAt('B'), req), 'lolos', controller.name);
  }
});

test('Kepala Cabang tetap terkunci di cabangnya; surat edaran tanpa cabang boleh dibuka', async () => {
  const head = { role: 'STORE_MANAGER', profile: { outletId: 'A' } };
  await assert.rejects(run(RequestsController, head, prismaAt('B'), { params: { id: '1' } }), { status: 403 });
  assert.equal(await run(RequestsController, head, prismaAt('A'), { params: { id: '1' } }), 'lolos');
  assert.equal(await run(LegalDocsController, HR, prismaAt(null), { params: { id: '1' } }), 'lolos');
});
