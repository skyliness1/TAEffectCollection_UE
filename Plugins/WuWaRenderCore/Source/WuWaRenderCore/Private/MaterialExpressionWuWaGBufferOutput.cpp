//CopyRight Thallium Acid & KuroGames. All Rights Reserved.
#include "MaterialExpressionWuWaGBufferOutput.h"

#if WITH_EDITOR
#include "MaterialCompiler.h"

FExpressionInput* UMaterialExpressionWuWaGBufferOutput::GetInput(int32 InputIndex)
{
	switch (InputIndex)
	{
	case 0:return &Emissive;
	case 1:return &EncodedNormal;
	case 2:return &EncodedBase;
	case 3:return &SurfaceColor;
	case 4:return &Motion;
	case 5:return &DeviceDepth;
	case 6:return &ToonData;
	default:return nullptr;	
	}
}

FName UMaterialExpressionWuWaGBufferOutput::GetInputName(int32 InputIndex) const
{
	static const FName Names[] = {
		TEXT("Emissive"),
		TEXT("EncodedNormal"),
		TEXT("EncodedBase"),
		TEXT("SurfaceColor"),
		TEXT("Motion"),
		TEXT("DeviceDepth"),
		TEXT("ToonData"),
	};
	
	FName InputName = NAME_None;
	
	if (InputIndex >= 0 && InputIndex < UE_ARRAY_COUNT(Names))
	{
		InputName = Names[InputIndex];
	}
	
	return InputName;
}

int32 UMaterialExpressionWuWaGBufferOutput::Compile(class FMaterialCompiler* Compiler, int32 OutputIndex)
{
	FExpressionInput* Input = GetInput(OutputIndex);
	if (!Input || !Input->GetTracedInput().Expression)
	{
		FName InputName = GetInputName(OutputIndex);
		return Compiler->Errorf(TEXT("WuWa Surface Buffer %s Is Missing"), *InputName.ToString());
	}
	return Compiler->CustomOutput(this, OutputIndex, Compiler->ForceCast(Input->Compile(Compiler), MCT_Float4));
}

void UMaterialExpressionWuWaGBufferOutput::GetCaption(TArray<FString>& OutCaptions) const
{
	OutCaptions.Add(TEXT("WuWa GBuffer Output"));
}

FExpressionInput* UMaterialExpressionWuWaOutlineStyleOutput::GetInput(int32 InputIndex)
{
	switch (InputIndex)
	{
	case 0:return &WidthStyle;
	case 1:return &AlphaWidth;
	case 2:return &DepthAndAlpha;
	default:return nullptr;	
	}
}

FName UMaterialExpressionWuWaOutlineStyleOutput::GetInputName(int32 InputIndex) const
{
	static const FName Names[] = {
		TEXT("WidthStyle"),
		TEXT("AlphaWidth"),
		TEXT("DepthAndAlpha"),
	};
	
	FName InputName = NAME_None;
	
	if (InputIndex >= 0 && InputIndex < UE_ARRAY_COUNT(Names))
	{
		InputName = Names[InputIndex];
	}
	
	return InputName;
}

int32 UMaterialExpressionWuWaOutlineStyleOutput::Compile(class FMaterialCompiler* Compiler, int32 OutputIndex)
{
	FExpressionInput* Input = GetInput(OutputIndex);
	if (!Input || !Input->GetTracedInput().Expression)
	{
		FName InputName = GetInputName(OutputIndex);
		return Compiler->Errorf(TEXT("WuWa Outline Style %s Is Missing"), *InputName.ToString());
	}
	return Compiler->CustomOutput(this, OutputIndex, Compiler->ForceCast(Input->Compile(Compiler), MCT_Float4));
}

void UMaterialExpressionWuWaOutlineStyleOutput::GetCaption(TArray<FString>& OutCaptions) const
{
	OutCaptions.Add(TEXT("WuWa Outline Style Output"));
}

#endif
