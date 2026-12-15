//CopyRight Thallium Acid & KuroGames. All Rights Reserved.

#include "WuWaRenderCoreModule.h"
#include "Modules/ModuleManager.h"
#include "Interfaces/IPluginManager.h"
#include "Misc/Paths.h"
#include "ShaderCore.h"

#define LOCTEXT_NAMESPACE "FWuWaRenderCoreModule"
DEFINE_LOG_CATEGORY(LogWuWaRenderCore);

void FWuWaRenderCoreModule::StartupModule()
{
	const TSharedPtr<IPlugin> Plugin = IPluginManager::Get().FindPlugin(TEXT("WuWaRenderCore"));
	const FString VirtualShaderDirectory = TEXT("/Plugin/WuWaRenderCore");
	
	if (Plugin.IsValid())
	{
		const FString RealShaderDirectory = FPaths::Combine(Plugin->GetBaseDir(), TEXT("Shaders"));
		
		if (FPaths::DirectoryExists(RealShaderDirectory) && !AllShaderSourceDirectoryMappings().Contains(VirtualShaderDirectory))
		{
			AddShaderSourceDirectoryMapping(VirtualShaderDirectory, RealShaderDirectory);
		}
		else
		{
			UE_LOG(LogWuWaRenderCore, Error ,TEXT("WuWaRenderCore Plugins Virtual Shader Directory Mapping Failed"));
		}
	}
	else
	{
		UE_LOG(LogWuWaRenderCore, Error ,TEXT("WuWaRenderCore Plugins Is Not Valid"));
	}
	
	UE_LOG(LogWuWaRenderCore, Log ,TEXT("WuWaRenderCore Plugins Loaded Successfully"));
}

void FWuWaRenderCoreModule::ShutdownModule()
{
	// This function may be called during shutdown to clean up your module.  For modules that support dynamic reloading,
	// we call this function before unloading the module.
}

#undef LOCTEXT_NAMESPACE

IMPLEMENT_MODULE(FWuWaRenderCoreModule, WuWaRenderCore);