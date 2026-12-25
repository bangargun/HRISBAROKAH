import { Module } from '@nestjs/common';
import { EmployeesModule } from '../employees/employees.module';
import { LegalDocsController } from './legal-docs.controller';
import { LegalDocsService } from './legal-docs.service';
import { ContractFileController, MyContractController } from './my-contract.controller';
import { MyContractService } from './my-contract.service';

@Module({
  imports: [EmployeesModule],
  controllers: [LegalDocsController, MyContractController, ContractFileController],
  providers: [LegalDocsService, MyContractService],
  exports: [LegalDocsService],
})
export class LegalDocsModule {}
