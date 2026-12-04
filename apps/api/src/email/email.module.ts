import { Global, Module } from '@nestjs/common';
import { EmailService } from './email.service';

/** Email for every module (decision 0079). */
@Global()
@Module({
  providers: [EmailService],
  exports: [EmailService],
})
export class EmailModule {}
