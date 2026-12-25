import { Module } from '@nestjs/common';
import { EmployeesService } from './employees.service';
import { EmployeesController } from './employees.controller';
import { EmployeeDocumentsController } from './employee-documents.controller';
import { EmployeeDocumentsService } from './employee-documents.service';
import { ProfileService } from './profile.service';
import { MyProfileController } from './my-profile.controller';
import { BankChangesController } from './bank-changes.controller';
import { EmployeePhotoController, PublicRegistrationController, RegistrationsController } from './registrations.controller';
import { RegistrationsService } from './registrations.service';

@Module({
  controllers: [
    EmployeeDocumentsController,
    EmployeePhotoController,
    EmployeesController,
    MyProfileController,
    BankChangesController,
    PublicRegistrationController,
    RegistrationsController,
  ],
  providers: [EmployeesService, EmployeeDocumentsService, ProfileService, RegistrationsService],
  exports: [EmployeesService, EmployeeDocumentsService],
})
export class EmployeesModule {}
