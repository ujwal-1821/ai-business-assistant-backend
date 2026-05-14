import { Module } from '@nestjs/common';
import { MedusaAdapter } from './medusa.adapter';

@Module({
  providers: [MedusaAdapter],
  exports: [MedusaAdapter],
})
export class MedusaModule {}
