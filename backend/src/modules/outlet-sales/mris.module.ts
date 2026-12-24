import { Module } from '@nestjs/common';
import { MrisClient } from './mris.client';

/** Pembaca MRIS dipakai bersama oleh Penjualan outlet dan KPI, termasuk simpanan sementaranya. */
@Module({ providers: [MrisClient], exports: [MrisClient] })
export class MrisModule {}
