// Copyright Epic Games, Inc. All Rights Reserved.

#include "TAEffectCollection.h"

#include "Misc/Paths.h"
#include "ShaderCore.h"

void FTAEffectCollectionModule::StartupModule()
{
	FDefaultGameModuleImpl::StartupModule();

	const FString ProjectShaderDir = FPaths::Combine(FPaths::ProjectDir(), TEXT("Shaders"));
	if (FPaths::DirectoryExists(ProjectShaderDir) && !AllShaderSourceDirectoryMappings().Contains(TEXT("/Project")))
	{
		AddShaderSourceDirectoryMapping(TEXT("/Project"), ProjectShaderDir);
	}
}

void FTAEffectCollectionModule::ShutdownModule()
{
	FDefaultGameModuleImpl::ShutdownModule();
}

IMPLEMENT_PRIMARY_GAME_MODULE(FTAEffectCollectionModule, TAEffectCollection, "TAEffectCollection");
