//CopyRight Thallium Acid & KuroGames. All Rights Reserved.

using UnrealBuildTool;
using System.IO;

public class WuWaRenderCore : ModuleRules
{
	public WuWaRenderCore(ReadOnlyTargetRules Target) : base(Target)
	{
		PCHUsage = PCHUsageMode.UseExplicitOrSharedPCHs;
		PublicDependencyModuleNames.AddRange(
			new []
			{
				"Core",
				"CoreUObject",
				"Engine"
			});
		PrivateDependencyModuleNames.AddRange(
			new []
			{
				"RenderCore",
				"RHI",
				"Renderer",
				"Projects"
			});
		PrivateIncludePaths.AddRange(
			new []
			{
				Path.Combine(EngineDirectory, "Source/Runtime/Renderer/Private"),
				Path.Combine(EngineDirectory, "Source/Runtime/Renderer/Internal")
			});
	}
}