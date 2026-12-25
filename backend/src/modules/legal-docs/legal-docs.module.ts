import { Module } from '@nestjs/common';
import { CrewKpiModule } from '../crew-kpi/crew-kpi.module';
import { EmployeesModule } from '../employees/employees.module';
import { PayrollModule } from '../payroll/payroll.module';
import { CompanyRulesService } from './company-rules.service';
import { LegalDocsController } from './legal-docs.controller';
import { LegalDocsService } from './legal-docs.service';
import { ContractFileController, MyCompanyRulesController, MyContractController } from './my-contract.controller';
import { MyContractService } from './my-contract.service';

@Module({
  imports: [EmployeesModule, PayrollModule, CrewKpiModule],
  controllers: [LegalDocsController, MyContractController, MyCompanyRulesController, ContractFileController],
  providers: [LegalDocsService, CompanyRulesService, MyContractService],
  exports: [LegalDocsService],
})
export class LegalDocsModule {}
