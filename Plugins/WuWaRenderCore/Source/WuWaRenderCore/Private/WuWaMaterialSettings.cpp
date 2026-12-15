//CopyRight Thallium Acid & KuroGames. All Rights Reserved.

#include "WuWaMaterialSettings.h"
#include "Materials/MaterialInterface.h"
#include "Materials/MaterialInstance.h"

const UWuWaMaterialSettings* UWuWaMaterialSettings::GetWuWaMaterialSettings(UMaterialInterface* Material)
{
	for (int32 Depth=0; Material && Depth < 64; ++Depth)
	{
		if (auto* Data=Cast<UWuWaMaterialSettings>(Material->GetAssetUserDataOfClass(StaticClass())))
		{
			return Data;
		}
		
		auto* Instance = Cast<UMaterialInstance>(Material);
		Material = Instance ? Instance->Parent.Get() : nullptr;
	}
	return nullptr;
}
