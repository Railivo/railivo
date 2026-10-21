import { Global, Module } from '@nestjs/common';
import { SettingsService } from '../settings/settings.service';
import { AccountsController } from './accounts.controller';
import { AccountsService } from './accounts.service';
import { BooksService } from './books.service';
import { PostingsService } from './postings.service';

/**
 * The accounts book (decision 0019). Global, because every operation that moves money posts
 * its voucher through PostingsService inside its own transaction.
 */
@Global()
@Module({
  controllers: [AccountsController],
  providers: [AccountsService, PostingsService, BooksService, SettingsService],
  exports: [AccountsService, PostingsService],
})
export class AccountsModule {}
