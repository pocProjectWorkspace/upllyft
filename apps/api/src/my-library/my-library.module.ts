import { Module } from '@nestjs/common';
import { LibraryResourcesModule } from '../library-resources/library-resources.module';
import { ResourceJourneyModule } from '../resource-journey/resource-journey.module';
import { MyLibraryController } from './my-library.controller';
import { MyLibraryService } from './my-library.service';
import { SignWorksheetFilesInterceptor, WorksheetFilesService } from '../worksheets/worksheet-files';

@Module({
  imports: [LibraryResourcesModule, ResourceJourneyModule],
  controllers: [MyLibraryController],
  providers: [MyLibraryService, WorksheetFilesService, SignWorksheetFilesInterceptor],
})
export class MyLibraryModule {}
