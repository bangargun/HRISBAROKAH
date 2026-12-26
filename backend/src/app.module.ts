import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { PrismaModule } from './prisma/prisma.module';
import { AuthModule } from './modules/auth/auth.module';
import { OutletsModule } from './modules/outlets/outlets.module';
import { BreaksModule } from './modules/breaks/breaks.module';
import { BotModule } from './modules/bot/bot.module';
import { EmployeesModule } from './modules/employees/employees.module';
import { AttendanceModule } from './modules/attendance/attendance.module';
import { DashboardModule } from './modules/dashboard/dashboard.module';
import { RequestsModule } from './modules/requests/requests.module';
import { FaceModule } from './modules/face/face.module';
import { SchedulesModule } from './modules/schedules/schedules.module';
import { PayrollModule } from './modules/payroll/payroll.module';
import { HolidaysModule } from './modules/holidays/holidays.module';
import { DepartmentsModule } from './modules/departments/departments.module';
import { SanctionsModule } from './modules/sanctions/sanctions.module';
import { ExitsModule } from './modules/exits/exits.module';
import { DailyReportsModule } from './modules/daily-reports/daily-reports.module';
import { Survey360Module } from './modules/survey360/survey360.module';
import { InspectionsModule } from './modules/inspections/inspections.module';
import { KioskModule } from './modules/kiosk/kiosk.module';
import { AccessModule } from './modules/access/access.module';
import { CoachingModule } from './modules/coaching/coaching.module';
import { LegalDocsModule } from './modules/legal-docs/legal-docs.module';
import { TransfersModule } from './modules/transfers/transfers.module';
import { TrainingModule } from './modules/training/training.module';
import { HealthModule } from './modules/health/health.module';
import { NotificationsModule } from './modules/notifications/notifications.module';
import { SopModule } from './modules/sop/sop.module';
import { ReligionModule } from './modules/religion/religion.module';
import { KnowledgeModule } from './modules/knowledge/knowledge.module';
import { InboxModule } from './modules/inbox/inbox.module';
import { OfficeKpiModule } from './modules/office-kpi/office-kpi.module';
import { CrewKpiModule } from './modules/crew-kpi/crew-kpi.module';
import { TasksModule } from './modules/tasks/tasks.module';
import { WorshipModule } from './modules/worship/worship.module';
import { KpiModule } from './modules/kpi/kpi.module';
import { OutletSalesModule } from './modules/outlet-sales/outlet-sales.module';
import { APP_INTERCEPTOR } from '@nestjs/core';
import { OutletScopeInterceptor } from './common/interceptors/outlet-scope.interceptor';
import { SignUploadsInterceptor } from './common/interceptors/sign-uploads.interceptor';
import { StripSecretsInterceptor } from './common/interceptors/strip-secrets.interceptor';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true }),
    PrismaModule,
    AuthModule,
    OutletsModule,
    EmployeesModule,
    AttendanceModule,
    DashboardModule,
    RequestsModule,
    FaceModule,
    SchedulesModule,
    PayrollModule,
    HolidaysModule,
    DepartmentsModule,
    SanctionsModule,
    ExitsModule,
    DailyReportsModule,
    Survey360Module,
    InspectionsModule,
    KioskModule,
    AccessModule,
    CoachingModule,
    LegalDocsModule,
    TransfersModule,
    TrainingModule,
    HealthModule,
    NotificationsModule,
    SopModule,
    ReligionModule,
    KnowledgeModule,
    InboxModule,
    CrewKpiModule,
    OfficeKpiModule,
    TasksModule,
    WorshipModule,
    KpiModule,
    OutletSalesModule,
    BreaksModule,
    BotModule,
  ],
  controllers: [],
  providers: [
    { provide: APP_INTERCEPTOR, useClass: StripSecretsInterceptor },
    { provide: APP_INTERCEPTOR, useClass: SignUploadsInterceptor },
    { provide: APP_INTERCEPTOR, useClass: OutletScopeInterceptor },
  ],
})
export class AppModule {}
